import { hkdfSync } from 'node:crypto';

import {
  remainingToCollectMinor,
  CourierAccountSchema,
  CourierParcelSchema,
  type ConnectCourierInput,
  type CourierAccount as CourierAccountView,
  type CourierParcel as CourierParcelView,
  type CourierProvider,
  type SellerOrder,
} from '@atlas/contracts';
import type { Pool } from 'pg';

import { openSecret, sealSecret } from '../identity/password/credential-crypto.js';
import {
  adapterFor,
  CourierError,
  type CourierAccount,
  type CourierAdapter,
  type CourierWilayaRate,
  type CourierParcel,
  type StopDesk,
} from './couriers.js';

export const COURIER_SERVICE = Symbol('atlas.couriers');

/** Why a parcel cannot be created, beyond the courier's own refusals (CourierError). */
export class ParcelError extends Error {
  public constructor(
    public readonly code:
      | 'NOT_CONNECTED'
      | 'ORDER_STATE'
      | 'DESTINATION_MISSING'
      | 'STOP_DESK_UNAVAILABLE'
      | 'NOT_FOUND',
  ) {
    super(code);
    this.name = 'ParcelError';
  }
}

const iso = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const PARCEL_JSON = `jsonb_build_object('sellerOrderId', seller_order_id, 'provider', provider,
  'tracking', tracking, 'labelUrl', label_url, 'status', status, 'stage', stage,
  'stopDesk', CASE WHEN stop_desk_id IS NULL THEN NULL
    ELSE jsonb_build_object('name', stop_desk_name, 'address', stop_desk_address) END,
  'statusReadAt', ${iso('status_read_at')}, 'createdAt', ${iso('created_at')})`;

/** Each step starts courier reads for this long at most (each read: 10 s at most). */
export const RATE_STEP_MS = 6_000;

export interface RateImportView {
  readonly id: string;
  readonly provider: CourierProvider;
  readonly fromWilaya: string;
  readonly status: 'FETCHING' | 'READY' | 'APPLIED' | 'FAILED';
  /** Courier wilayas read and to read (known after the first step). */
  readonly done: number;
  readonly total: number | null;
  readonly failure: string | null;
  readonly createdAt: string;
  readonly appliedAt: string | null;
}

interface RateImportRow {
  id: string;
  provider: CourierProvider;
  from_wilaya: string;
  status: RateImportView['status'];
  pending: number[] | null;
  fetched: Record<string, CourierWilayaRate>;
  failure: string | null;
  created_at: Date;
  updated_at: Date;
  applied_at: Date | null;
}

function rateImportView(row: RateImportRow): RateImportView {
  const done = Object.keys(row.fetched).length;
  return {
    id: row.id,
    provider: row.provider,
    fromWilaya: row.from_wilaya,
    status: row.status,
    done,
    total: row.pending === null ? null : done + row.pending.length,
    failure: row.failure,
    createdAt: row.created_at.toISOString(),
    appliedAt: row.applied_at?.toISOString() ?? null,
  };
}

/**
 * Sellers' courier accounts and the parcels created from their orders. Credentials are sealed
 * with a key derived from the identity key (never the key itself), checked with the courier
 * before they are kept, and never returned or logged.
 */
/**
 * The office a parcel goes to: the one the seller names, else the one the customer picked at
 * checkout (livraison simple, Yalidine only); none for home delivery.
 */
export function parcelDeskId(
  provider: CourierProvider,
  stopDeskId: string | undefined,
  snapshot: SellerOrder['snapshot'],
): string | undefined {
  if (stopDeskId !== undefined) return stopDeskId;
  const rate = snapshot.deliveryRate;
  return provider === 'yalidine' && rate?.mode === 'STOP_DESK' ? rate.desk?.id : undefined;
}

export class CourierService {
  private readonly key: Buffer;

  public constructor(
    private readonly pool: Pool,
    identityKey: Buffer,
    private readonly adapters: (provider: CourierProvider) => CourierAdapter = (provider) =>
      adapterFor(provider),
  ) {
    this.key = Buffer.from(
      hkdfSync('sha256', identityKey, Buffer.alloc(0), 'atlas-courier-credentials', 32),
    );
  }

  public async list(sellerId: string): Promise<CourierAccountView[]> {
    const rows = await this.pool.query<{ account: unknown }>(
      `SELECT jsonb_build_object('provider', provider, 'host', host,
         'fromWilayaName', from_wilaya_name, 'connectedAt', ${iso('connected_at')}) AS account
       FROM sellers.courier_accounts WHERE seller_id = $1 ORDER BY provider`,
      [sellerId],
    );
    return rows.rows.map((row) => CourierAccountSchema.parse(row.account));
  }

  /** Checks the credentials with the courier, then keeps them (replacing earlier ones). */
  public async connect(
    sellerId: string,
    userId: string,
    input: ConnectCourierInput,
    correlationId: string,
  ): Promise<CourierAccountView> {
    let fromWilayaName: string | null = null;
    if (input.provider === 'yalidine') {
      const wilaya = await this.pool.query<{ name: string }>(
        `SELECT w.name_fr AS name FROM locations.wilayas w
         JOIN locations.dataset_versions v ON v.id = w.dataset_version_id
         WHERE w.code = $1 ORDER BY v.is_active DESC, v.imported_at DESC LIMIT 1`,
        [input.fromWilayaCode],
      );
      fromWilayaName = wilaya.rows[0]?.name ?? null;
      if (fromWilayaName === null) throw new ParcelError('DESTINATION_MISSING');
    }
    const account: CourierAccount = {
      provider: input.provider,
      host: input.provider === 'ecotrack' ? input.host : null,
      fromWilayaName,
      credentials:
        input.provider === 'yalidine'
          ? { apiId: input.apiId, token: input.token }
          : { token: input.token },
    };
    await this.adapters(input.provider).check(account);
    const sealed = sealSecret(this.key, Buffer.from(JSON.stringify(account.credentials)));
    const saved = await this.pool.query<{ account: unknown }>(
      `INSERT INTO sellers.courier_accounts
         (seller_id, provider, host, from_wilaya_name, credentials, connected_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (seller_id, provider) DO UPDATE SET host = EXCLUDED.host,
         from_wilaya_name = EXCLUDED.from_wilaya_name, credentials = EXCLUDED.credentials,
         connected_by = EXCLUDED.connected_by, connected_at = clock_timestamp()
       RETURNING jsonb_build_object('provider', provider, 'host', host,
         'fromWilayaName', from_wilaya_name, 'connectedAt', ${iso('connected_at')}) AS account`,
      [sellerId, input.provider, account.host, fromWilayaName, sealed, userId],
    );
    await this.audit(userId, sellerId, 'seller.courier_connected', sellerId, correlationId, {
      provider: input.provider,
      host: account.host,
    });
    return CourierAccountSchema.parse(saved.rows[0]?.account);
  }

  public async disconnect(
    sellerId: string,
    userId: string,
    provider: CourierProvider,
    correlationId: string,
  ): Promise<boolean> {
    const removed = await this.pool.query(
      'DELETE FROM sellers.courier_accounts WHERE seller_id = $1 AND provider = $2',
      [sellerId, provider],
    );
    if (removed.rowCount !== 1) return false;
    await this.audit(userId, sellerId, 'seller.courier_removed', sellerId, correlationId, {
      provider,
    });
    return true;
  }

  public async parcel(sellerId: string, sellerOrderId: string): Promise<CourierParcelView | null> {
    const found = await this.pool.query<{ parcel: unknown }>(
      `SELECT ${PARCEL_JSON} AS parcel FROM commerce.courier_parcels
       WHERE seller_order_id = $1 AND seller_id = $2`,
      [sellerOrderId, sellerId],
    );
    return found.rows[0] ? CourierParcelSchema.parse(found.rows[0].parcel) : null;
  }

  /**
   * Creates the courier parcel for an accepted order, once: a second call returns the first
   * parcel. The amount collected is what the buyer pays on delivery (items, delivery, discount).
   */
  public async createParcel(
    order: SellerOrder,
    userId: string,
    provider: CourierProvider,
    correlationId: string,
    stopDeskId?: string,
  ): Promise<CourierParcelView> {
    const sellerId = order.snapshot.sellerId;
    const existing = await this.parcel(sellerId, order.id);
    if (existing) return existing;
    // Only real orders reach a real courier: a test order never creates a parcel.
    if (order.dataClass !== 'live' || !['ACCEPTED', 'PREPARING'].includes(order.status))
      throw new ParcelError('ORDER_STATE');
    const contact = order.deliveryContact;
    const destination = order.snapshot.deliveryRate?.destination;
    if (!contact || !destination?.wilaya) throw new ParcelError('DESTINATION_MISSING');
    const account = await this.account(sellerId, provider);
    let stopDesk: StopDesk | null = null;
    stopDeskId = parcelDeskId(provider, stopDeskId, order.snapshot);
    if (stopDeskId !== undefined) {
      // The office must be one the courier lists for the order's wilaya, read now.
      stopDesk =
        (await this.desks(account, destination.wilaya.code)).find(
          (desk) => desk.id === stopDeskId,
        ) ?? null;
      if (stopDesk === null) throw new ParcelError('STOP_DESK_UNAVAILABLE');
    }
    const parcel: CourierParcel = {
      reference: order.id,
      recipientName: contact.recipientName,
      phone: contact.phone,
      // No street address since the simple checkout: the courier calls; the commune locates it.
      address: contact.addressLine ?? destination.name.fr,
      wilayaCode: destination.wilaya.code,
      wilayaName: destination.wilaya.name.fr,
      communeName:
        destination.kind === 'WILAYA' ? (contact.city ?? destination.name.fr) : destination.name.fr,
      amountDzd: Math.round(remainingToCollectMinor(order) / 100),
      products: order.snapshot.items
        .map(
          (item) =>
            `${item.title.fr}${item.variantLabel ? ` — ${item.variantLabel}` : ''}${item.packSize ? ` (pack de ${item.packSize})` : ''} × ${item.quantity}`,
        )
        .join(', ')
        .slice(0, 250),
      note: contact.note ?? null,
      stopDesk: stopDesk && { id: stopDesk.id, communeName: stopDesk.communeName },
    };
    const created = await this.adapters(provider).create(account, parcel);
    const saved = await this.pool.query<{ parcel: unknown }>(
      `INSERT INTO commerce.courier_parcels
         (seller_order_id, seller_id, provider, tracking, label_url, created_by, stop_desk_id,
          stop_desk_name, stop_desk_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (seller_order_id) DO NOTHING RETURNING ${PARCEL_JSON} AS parcel`,
      [
        order.id,
        sellerId,
        provider,
        created.tracking,
        created.labelUrl,
        userId,
        stopDesk?.id ?? null,
        stopDesk?.name ?? null,
        stopDesk?.address ?? null,
      ],
    );
    // A concurrent request created it first: keep that one.
    if (!saved.rows[0]) return (await this.parcel(sellerId, order.id)) as CourierParcelView;
    await this.audit(userId, sellerId, 'order.parcel_created', order.id, correlationId, {
      provider,
      tracking: created.tracking,
      stopDeskId: stopDesk?.id ?? null,
    });
    return CourierParcelSchema.parse(saved.rows[0].parcel);
  }

  /** The courier offices in the order's wilaya, for a stop-desk parcel (Yalidine only). */
  public async stopDesks(order: SellerOrder, provider: CourierProvider): Promise<StopDesk[]> {
    const wilaya = order.snapshot.deliveryRate?.destination.wilaya;
    if (!wilaya) throw new ParcelError('DESTINATION_MISSING');
    return this.desks(await this.account(order.snapshot.sellerId, provider), wilaya.code);
  }

  /**
   * The shop's Yalidine offices in a wilaya ("16"), for the customer's checkout; null when the
   * shop has no Yalidine account (only Yalidine lists offices).
   */
  public async connectedDesks(sellerId: string, wilayaCode: string): Promise<StopDesk[] | null> {
    let account: CourierAccount;
    try {
      account = await this.account(sellerId, 'yalidine');
    } catch (error) {
      if (error instanceof ParcelError && error.code === 'NOT_CONNECTED') return null;
      throw error;
    }
    return this.desks(account, wilayaCode);
  }

  private async desks(account: CourierAccount, wilayaCode: string): Promise<StopDesk[]> {
    if (account.provider !== 'yalidine') throw new ParcelError('STOP_DESK_UNAVAILABLE');
    return this.adapters(account.provider).stopDesks(account, wilayaCode);
  }

  /** The seller's account for a courier, credentials opened (never leaves the API). */
  /**
   * Starts reading the seller's courier prices from its origin wilaya (a running import of the
   * shop is replaced), then reads a first part (see `stepRateImport`).
   */
  public async startRateImport(
    sellerId: string,
    provider: CourierProvider,
    fromWilaya: string,
  ): Promise<RateImportView> {
    const account = await this.account(sellerId, provider);
    await this.pool.query(
      `UPDATE sellers.courier_rate_imports SET status = 'FAILED', failure = 'REPLACED',
         updated_at = date_trunc('milliseconds', clock_timestamp())
       WHERE seller_id = $1 AND status IN ('FETCHING', 'READY')`,
      [sellerId],
    );
    const created = await this.pool.query<{ id: string }>(
      `INSERT INTO sellers.courier_rate_imports (seller_id, provider, from_wilaya, status)
       VALUES ($1, $2, $3, 'FETCHING') RETURNING id`,
      [sellerId, provider, fromWilaya],
    );
    return this.stepRateImport(sellerId, (created.rows[0] as { id: string }).id, account);
  }

  /**
   * Reads the next part of a running import for at most `RATE_STEP_MS` (the courier's rate
   * limits spread the reading over several steps). Two steps at once: one result is kept.
   */
  public async stepRateImport(
    sellerId: string,
    id: string,
    known?: CourierAccount,
  ): Promise<RateImportView> {
    const row = await this.rateImportRow(sellerId, id);
    if (row.status !== 'FETCHING') return rateImportView(row);
    const account = known ?? (await this.account(sellerId, row.provider));
    try {
      const step = await this.adapters(row.provider).rates(
        account,
        Number(row.from_wilaya),
        row.pending,
        Date.now() + RATE_STEP_MS,
      );
      await this.pool.query(
        `UPDATE sellers.courier_rate_imports
         SET fetched = fetched || $3::jsonb, pending = $4::integer[],
           status = CASE WHEN cardinality($4::integer[]) = 0 THEN 'READY' ELSE 'FETCHING' END,
           updated_at = date_trunc('milliseconds', clock_timestamp())
         WHERE id = $1 AND seller_id = $2 AND status = 'FETCHING' AND updated_at = $5`,
        [id, sellerId, JSON.stringify(step.fetched), step.pending, row.updated_at],
      );
    } catch (error) {
      if (!(error instanceof CourierError)) throw error;
      await this.pool.query(
        `UPDATE sellers.courier_rate_imports SET status = 'FAILED', failure = $3,
           updated_at = date_trunc('milliseconds', clock_timestamp())
         WHERE id = $1 AND seller_id = $2 AND status = 'FETCHING'`,
        [
          id,
          sellerId,
          error.code === 'CREDENTIALS_REFUSED' ? 'COURIER_REFUSED' : 'COURIER_UNAVAILABLE',
        ],
      );
    }
    return rateImportView(await this.rateImportRow(sellerId, id));
  }

  /** An import of this shop with the prices read so far. */
  public async rateImport(
    sellerId: string,
    id: string,
  ): Promise<RateImportView & { readonly fetched: Record<string, CourierWilayaRate> }> {
    const row = await this.rateImportRow(sellerId, id);
    return { ...rateImportView(row), fetched: row.fetched };
  }

  /** The shop's latest import, if any. */
  public async latestRateImport(sellerId: string): Promise<RateImportView | null> {
    const latest = await this.pool.query<{ id: string }>(
      `SELECT id FROM sellers.courier_rate_imports WHERE seller_id = $1
       ORDER BY created_at DESC LIMIT 1`,
      [sellerId],
    );
    const id = latest.rows[0]?.id;
    return id ? rateImportView(await this.rateImportRow(sellerId, id)) : null;
  }

  /** Marks a ready import applied (once): false when it was not ready any more. */
  public async markRateImportApplied(sellerId: string, id: string): Promise<boolean> {
    const updated = await this.pool.query(
      `UPDATE sellers.courier_rate_imports SET status = 'APPLIED',
         applied_at = date_trunc('milliseconds', clock_timestamp()),
         updated_at = date_trunc('milliseconds', clock_timestamp())
       WHERE id = $1 AND seller_id = $2 AND status = 'READY'`,
      [id, sellerId],
    );
    return (updated.rowCount ?? 0) === 1;
  }

  private async rateImportRow(sellerId: string, id: string): Promise<RateImportRow> {
    const result = await this.pool.query<RateImportRow>(
      `SELECT id, provider, from_wilaya, status, pending, fetched, failure, created_at,
         updated_at, applied_at
       FROM sellers.courier_rate_imports WHERE id = $1 AND seller_id = $2`,
      [id, sellerId],
    );
    const row = result.rows[0];
    if (!row) throw new ParcelError('NOT_FOUND');
    return row;
  }

  private async account(sellerId: string, provider: CourierProvider): Promise<CourierAccount> {
    const stored = await this.pool.query<{
      host: string | null;
      from_wilaya_name: string | null;
      credentials: Buffer;
    }>(
      `SELECT host, from_wilaya_name, credentials FROM sellers.courier_accounts
       WHERE seller_id = $1 AND provider = $2`,
      [sellerId, provider],
    );
    const row = stored.rows[0];
    if (!row) throw new ParcelError('NOT_CONNECTED');
    return {
      provider,
      host: row.host,
      fromWilayaName: row.from_wilaya_name,
      credentials: this.open(row.credentials),
    };
  }

  private open(sealed: Buffer): CourierAccount['credentials'] {
    return JSON.parse(
      openSecret(this.key, sealed).toString('utf8'),
    ) as CourierAccount['credentials'];
  }

  /**
   * Reads the courier status of open parcels: a few per run, each parcel at most every
   * `everyMinutes`, in parallel (one slow courier does not hold the others). A failed read is
   * retried at the next interval; the order state itself never changes here (seller action only).
   */
  public async syncStatuses(
    batch = 10,
    everyMinutes = 30,
  ): Promise<{ read: number; failed: number }> {
    const due = await this.pool.query<{
      seller_order_id: string;
      provider: CourierProvider;
      tracking: string;
      host: string | null;
      from_wilaya_name: string | null;
      credentials: Buffer;
    }>(
      `WITH due AS (
         SELECT p.seller_order_id, a.host, a.from_wilaya_name, a.credentials
         FROM commerce.courier_parcels p
         JOIN sellers.courier_accounts a ON a.seller_id = p.seller_id AND a.provider = p.provider
         WHERE NOT p.status_final AND p.created_at > clock_timestamp() - interval '60 days'
           AND (p.status_checked_at IS NULL
             OR p.status_checked_at < clock_timestamp() - make_interval(mins => $2))
         ORDER BY p.status_checked_at NULLS FIRST LIMIT $1 FOR UPDATE OF p SKIP LOCKED)
       UPDATE commerce.courier_parcels p SET status_checked_at = clock_timestamp()
       FROM due WHERE p.seller_order_id = due.seller_order_id
       RETURNING p.seller_order_id, p.provider, p.tracking, due.host, due.from_wilaya_name,
         due.credentials`,
      [batch, everyMinutes],
    );
    const outcomes = await Promise.all(
      due.rows.map(async (row) => {
        try {
          const reading = await this.adapters(row.provider).status(
            {
              provider: row.provider,
              host: row.host,
              fromWilayaName: row.from_wilaya_name,
              credentials: this.open(row.credentials),
            },
            row.tracking,
          );
          if (reading === null) return false;
          await this.pool.query(
            `UPDATE commerce.courier_parcels SET status = $2, stage = $3, status_final = $4,
               status_read_at = clock_timestamp() WHERE seller_order_id = $1`,
            [row.seller_order_id, reading.status, reading.stage, reading.final],
          );
          return true;
        } catch {
          return false;
        }
      }),
    );
    const read = outcomes.filter(Boolean).length;
    return { read, failed: outcomes.length - read };
  }

  private async audit(
    userId: string,
    sellerId: string,
    action: string,
    entityId: string,
    correlationId: string,
    after: Record<string, unknown>,
  ) {
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, after_data)
       VALUES ('seller_user', $1, $2, $3, 'SUCCEEDED', $4, $5, $6, $7)`,
      [
        userId,
        JSON.stringify({ type: 'SELLER', id: sellerId }),
        action,
        action.startsWith('order.') ? 'seller_order' : 'seller',
        entityId,
        correlationId,
        JSON.stringify(after),
      ],
    );
  }
}

export { CourierError };
