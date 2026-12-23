import { hkdfSync } from 'node:crypto';
import type { Pool } from 'pg';
import { openSecret, sealSecret } from '../identity/password/credential-crypto.js';
import { communeKey } from './courier-rates.js';
import {
  CourierError,
  ecotrack,
  GUEPEX_BASE,
  yalidine,
  type CourierAccount,
  type CourierAdapter,
  type CourierCredentials,
  type HttpFetch,
  type StopDesk,
} from './couriers.js';

/**
 * Atlas DZ's own courier accounts (approved canvas MoS7GT6tssXtYbMmMePeVo): every shop's
 * customers compare these couriers. Prices are read in steps (couriers limit how fast they
 * answer), from each wilaya where a shop hands over its parcels, and kept per commune.
 */
export const PLATFORM_COURIERS = Symbol('atlas.platform-couriers');
export type PlatformProvider = 'yalidine' | 'guepex' | 'ecotrack';

export class PlatformCourierError extends Error {
  public constructor(
    public readonly code: 'NOT_FOUND' | 'INVALID' | 'DUPLICATE',
    public readonly courierMessage: string | null = null,
  ) {
    super(code);
  }
}

export interface ConnectPlatformCourier {
  readonly provider: PlatformProvider;
  readonly name: string;
  readonly host?: string | undefined;
  readonly apiId?: string | undefined;
  readonly token: string;
}

export interface FeeSettings {
  readonly feeMinor: number;
  readonly feeBps: number;
  readonly roundToMinor: number;
  readonly staleDays: number;
}

/** One way to receive a shop's parcel: a courier, home or office, and its final price. */
export interface DeliveryOption {
  readonly accountId: string;
  readonly courier: string;
  readonly mode: 'HOME' | 'DESK';
  /** What the customer pays: courier price plus the Atlas DZ fee, rounded up. */
  readonly priceMinor: number;
  /** The courier's own price and the Atlas DZ fee, for shops and staff. */
  readonly courierMinor: number;
  readonly feeMinor: number;
}

interface AccountRow {
  id: string;
  provider: PlatformProvider;
  host: string | null;
  name: string;
  credentials: Buffer;
  enabled: boolean;
  status: 'NEW' | 'OK' | 'FAILED';
  failure: string | null;
  synced_at: Date | null;
  connected_at: Date;
  /** A shop's own account (its connection's twin); null: Atlas DZ's. */
  seller_id: string | null;
}

interface CommuneRow {
  id: string;
  code: string;
  name: string;
  wilaya_code: string;
}

/** A price row read for one destination: per commune, else for its whole wilaya. */
interface RateRow {
  account_id: string;
  home_minor: number | null;
  desk_minor: number | null;
}

/** Each step reads couriers for this long at most (each read: 10 s at most). */
export const PLATFORM_STEP_MS = 6_000;
/** Prices are read again after this long. */
const REFRESH_HOURS = 24;
/** Offices are read again after this long (read when a customer first asks). */
const DESK_DAYS = 7;

/**
 * The courier's wilaya number for a commune: couriers number 58 wilayas, the register 69 since
 * 2026; a commune's 2021 statistical code keeps its former wilaya.
 */
export const courierWilaya = (commune: { code: string; wilaya_code: string }) =>
  Number(/^ons2021-(\d{2})\d{2}/.exec(commune.code)?.[1] ?? commune.wilaya_code);

/** The customer's price: courier price plus fee (fixed and percent), rounded up. */
export function finalPrice(courierMinor: number, fees: FeeSettings) {
  const raw = courierMinor + fees.feeMinor + Math.ceil((courierMinor * fees.feeBps) / 10_000);
  const price =
    fees.roundToMinor > 0 ? Math.ceil(raw / fees.roundToMinor) * fees.roundToMinor : raw;
  return { priceMinor: price, feeMinor: price - courierMinor };
}

const dinarsToMinor = (value: number | null) => (value === null ? null : Math.round(value * 100));

export class PlatformCourierService {
  private readonly key: Buffer;

  public constructor(
    private readonly pool: Pool,
    identityKey: Buffer,
    private readonly fetcher: HttpFetch = fetch,
  ) {
    // The same key as sellers' courier accounts (one place derives it).
    this.key = Buffer.from(
      hkdfSync('sha256', identityKey, Buffer.alloc(0), 'atlas-courier-credentials', 32),
    );
  }

  private adapter(provider: PlatformProvider): CourierAdapter {
    if (provider === 'ecotrack') return ecotrack(this.fetcher);
    return provider === 'guepex' ? yalidine(this.fetcher, GUEPEX_BASE) : yalidine(this.fetcher);
  }

  private account(row: Pick<AccountRow, 'provider' | 'host' | 'credentials'>): CourierAccount {
    const credentials = JSON.parse(
      openSecret(this.key, row.credentials).toString('utf8'),
    ) as CourierCredentials;
    return {
      provider: row.provider === 'ecotrack' ? 'ecotrack' : 'yalidine',
      host: row.host,
      fromWilayaName: null,
      credentials,
    };
  }

  public async fees(): Promise<FeeSettings> {
    const { rows } = await this.pool.query<{
      fee_minor: number;
      fee_bps: number;
      round_to_minor: number;
      stale_days: number;
    }>('SELECT fee_minor, fee_bps, round_to_minor, stale_days FROM platform.delivery_fee_settings');
    const row = rows[0];
    return {
      feeMinor: row?.fee_minor ?? 0,
      feeBps: row?.fee_bps ?? 0,
      roundToMinor: row?.round_to_minor ?? 1000,
      staleDays: row?.stale_days ?? 7,
    };
  }

  public async setFees(input: FeeSettings, staffId: string): Promise<FeeSettings> {
    await this.pool.query(
      `UPDATE platform.delivery_fee_settings SET fee_minor = $1, fee_bps = $2,
         round_to_minor = $3, stale_days = $4, updated_by = $5, updated_at = clock_timestamp()`,
      [input.feeMinor, input.feeBps, input.roundToMinor, input.staleDays, staffId],
    );
    return this.fees();
  }

  /** Accounts with what was read for them, and the fee. */
  public async overview() {
    const [accounts, fees, origins] = await Promise.all([
      this.pool.query<
        AccountRow & { communes: number; wilayas: number; desks: number; reading: boolean }
      >(
        `SELECT a.*,
           (SELECT count(DISTINCT r.commune_id)::int FROM platform.courier_rates r
             WHERE r.account_id = a.id AND r.commune_id IS NOT NULL AND r.home_minor IS NOT NULL) AS communes,
           (SELECT count(DISTINCT r.to_wilaya)::int FROM platform.courier_rates r
             WHERE r.account_id = a.id AND r.home_minor IS NOT NULL) AS wilayas,
           (SELECT count(*)::int FROM platform.courier_desks d WHERE d.account_id = a.id) AS desks,
           EXISTS (SELECT 1 FROM platform.courier_rate_reads rr
             WHERE rr.account_id = a.id AND rr.finished_at IS NULL) AS reading
         FROM platform.courier_accounts a WHERE a.seller_id IS NULL ORDER BY a.connected_at`,
      ),
      this.fees(),
      this.origins(),
    ]);
    return {
      accounts: accounts.rows.map((row) => ({
        id: row.id,
        provider: row.provider,
        host: row.host,
        name: row.name,
        enabled: row.enabled,
        status: row.status,
        failure: row.failure,
        reading: row.reading || (row.status !== 'FAILED' && row.synced_at === null),
        syncedAt: row.synced_at?.toISOString() ?? null,
        connectedAt: row.connected_at.toISOString(),
        communes: row.communes,
        wilayas: row.wilayas,
        desks: row.desks,
      })),
      fees,
      pickupWilayas: origins.length,
    };
  }

  /** Checks the key with the courier, then keeps it (sealed). Offered once staff switch it on. */
  public async connect(
    input: ConnectPlatformCourier,
    staffId: string,
    correlationId: string,
  ): Promise<string> {
    if (input.provider === 'ecotrack' && !input.host) throw new PlatformCourierError('INVALID');
    if (input.provider !== 'ecotrack' && !input.apiId) throw new PlatformCourierError('INVALID');
    const credentials: CourierCredentials =
      input.provider === 'ecotrack'
        ? { token: input.token }
        : { apiId: input.apiId ?? '', token: input.token };
    const host = input.provider === 'ecotrack' ? (input.host ?? null) : null;
    await this.adapter(input.provider).check({
      provider: input.provider === 'ecotrack' ? 'ecotrack' : 'yalidine',
      host,
      fromWilayaName: null,
      credentials,
    });
    const sealed = sealSecret(this.key, Buffer.from(JSON.stringify(credentials)));
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO platform.courier_accounts (provider, host, name, credentials, connected_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid), provider,
         coalesce(host, '')) DO UPDATE SET name = EXCLUDED.name,
         credentials = EXCLUDED.credentials, connected_by = EXCLUDED.connected_by,
         connected_at = clock_timestamp(), status = 'NEW', failure = NULL, synced_at = NULL
       RETURNING id`,
      [input.provider, host, input.name.trim(), sealed, staffId],
    );
    const id = rows[0]?.id;
    if (!id) throw new PlatformCourierError('INVALID');
    await this.pool.query('DELETE FROM platform.courier_rate_reads WHERE account_id = $1', [id]);
    await this.audit(
      staffId,
      'courier.platform_connected',
      id,
      { provider: input.provider, host },
      correlationId,
    );
    return id;
  }

  public async update(
    id: string,
    change: { enabled?: boolean; name?: string },
    staffId: string,
    correlationId: string,
  ) {
    const { rowCount } = await this.pool.query(
      `UPDATE platform.courier_accounts SET enabled = coalesce($2, enabled),
         name = coalesce($3, name) WHERE id = $1 AND seller_id IS NULL`,
      [id, change.enabled ?? null, change.name?.trim() ?? null],
    );
    if (rowCount !== 1) throw new PlatformCourierError('NOT_FOUND');
    await this.audit(staffId, 'courier.platform_changed', id, change, correlationId);
  }

  /** Read every price again at the next steps. */
  public async refresh(id: string): Promise<void> {
    const { rowCount } = await this.pool.query(
      `UPDATE platform.courier_accounts SET synced_at = NULL, status = 'NEW', failure = NULL
       WHERE id = $1`,
      [id],
    );
    if (rowCount !== 1) throw new PlatformCourierError('NOT_FOUND');
    await this.pool.query('DELETE FROM platform.courier_rate_reads WHERE account_id = $1', [id]);
  }

  public async remove(id: string, staffId: string, correlationId: string): Promise<void> {
    const { rowCount } = await this.pool.query(
      'DELETE FROM platform.courier_accounts WHERE id = $1 AND seller_id IS NULL',
      [id],
    );
    if (rowCount !== 1) throw new PlatformCourierError('NOT_FOUND');
    await this.audit(staffId, 'courier.platform_removed', id, {}, correlationId);
  }

  /**
   * Communes each shop's parcels can reach with Atlas DZ's couriers (from its pickup wilaya), so
   * pickers offer them although the shop does not deliver there itself. All approved shops
   * without `sellerIds`.
   */
  public async coverage(sellerIds?: readonly string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    const { rows: sellers } = await this.pool.query<{
      id: string;
      code: string;
      wilaya_code: string;
    }>(
      `SELECT s.id, c.code, w.code AS wilaya_code FROM sellers.sellers s
         JOIN locations.communes c ON c.id = s.pickup_commune_id
         JOIN locations.wilayas w ON w.id = c.wilaya_id
        WHERE s.status = 'APPROVED' AND ($1::uuid[] IS NULL OR s.id = ANY($1::uuid[]))`,
      [sellerIds ?? null],
    );
    if (sellers.length === 0) return result;
    const fees = await this.fees();
    // Every shop at once, each from its own pickup wilaya (it was one query per shop).
    const { rows } = await this.pool.query<{
      seller_id: string;
      commune_id: string | null;
      to_wilaya: number;
    }>(
      `SELECT DISTINCT s.seller_id, r.commune_id, r.to_wilaya
         FROM unnest($1::uuid[], $2::int[]) AS s(seller_id, origin)
         JOIN platform.courier_accounts a ON a.seller_id = s.seller_id
         JOIN platform.courier_rates r ON r.account_id = a.id
        WHERE a.enabled AND a.status = 'OK'
          AND a.synced_at > clock_timestamp() - make_interval(days => $3)
          AND r.from_wilaya IN (s.origin, 0)
          AND (r.home_minor IS NOT NULL OR (r.desk_minor IS NOT NULL AND a.provider <> 'ecotrack'))`,
      [sellers.map((seller) => seller.id), sellers.map(courierWilaya), fees.staleDays],
    );
    let communes: CommuneRow[] | null = null;
    for (const seller of sellers) {
      const mine = rows.filter((row) => row.seller_id === seller.id);
      const ids = new Set(mine.flatMap((row) => (row.commune_id ? [row.commune_id] : [])));
      const wholeWilayas = new Set(
        mine.filter((row) => !row.commune_id).map((row) => row.to_wilaya),
      );
      if (wholeWilayas.size > 0) {
        communes ??= await this.communes();
        for (const commune of communes)
          if (wholeWilayas.has(courierWilaya(commune))) ids.add(commune.id);
      }
      result.set(seller.id, [...ids]);
    }
    return result;
  }

  /** The shop's pickup commune (couriers' prices are counted from its wilaya), or null. */
  public async pickup(sellerId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ pickup_commune_id: string | null }>(
      'SELECT pickup_commune_id FROM sellers.sellers WHERE id = $1',
      [sellerId],
    );
    return rows[0]?.pickup_commune_id ?? null;
  }

  public async setPickup(
    sellerId: string,
    communeId: string,
    userId: string,
    correlationId: string,
  ): Promise<void> {
    const { rowCount } = await this.pool.query(
      `UPDATE sellers.sellers SET pickup_commune_id = c.id FROM locations.communes c
        WHERE sellers.sellers.id = $1 AND c.id = $2 AND c.is_active`,
      [sellerId, communeId],
    );
    if (rowCount !== 1) throw new PlatformCourierError('NOT_FOUND');
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, after_data)
       VALUES ('seller_user', $1, $2, 'seller.pickup_changed', 'SUCCEEDED', 'seller', $3, $4, $5)`,
      [
        userId,
        JSON.stringify({ type: 'SELLER', id: sellerId }),
        sellerId,
        correlationId,
        JSON.stringify({ pickupCommuneId: communeId }),
      ],
    );
    // A new pickup wilaya: the next steps read couriers' prices from it (see step).
  }

  /** Courier wilaya numbers where approved shops hand over parcels. */
  private async origins(): Promise<number[]> {
    const { rows } = await this.pool.query<{ code: string; wilaya_code: string }>(
      `SELECT DISTINCT c.code, w.code AS wilaya_code FROM sellers.sellers s
         JOIN locations.communes c ON c.id = s.pickup_commune_id
         JOIN locations.wilayas w ON w.id = c.wilaya_id
        WHERE s.status = 'APPROVED'`,
    );
    return [...new Set(rows.map(courierWilaya))]
      .filter((n) => n >= 1 && n <= 58)
      .sort((a, b) => a - b);
  }

  private async communes(): Promise<CommuneRow[]> {
    const { rows } = await this.pool.query<CommuneRow>(
      // Every register checkout may use (the test copy's reference one included).
      `SELECT c.id, c.code, c.name_fr AS name, w.code AS wilaya_code FROM locations.communes c
         JOIN locations.wilayas w ON w.id = c.wilaya_id
        WHERE c.is_active AND w.is_active`,
    );
    return rows;
  }

  /**
   * One step of reading prices (the minute tick): accounts not read for a day, each pickup
   * wilaya in turn, until `deadline`. A courier that refuses is marked FAILED with its message
   * and read again the next day (or when staff ask).
   */
  public async step(deadline = Date.now() + PLATFORM_STEP_MS): Promise<{ read: number }> {
    await this.syncShopAccounts();
    const shopOrigins = await this.shopOrigins();
    // Due: not read for a day (everything again), or a pickup wilaya not read yet (only it).
    const { rows: all } = await this.pool.query<AccountRow & { done: number[]; old: boolean }>(
      `SELECT a.*,
         coalesce(array_agg(r.from_wilaya) FILTER (WHERE r.finished_at IS NOT NULL), '{}') AS done,
         (a.synced_at IS NULL OR a.synced_at < clock_timestamp() - make_interval(hours => $1)) AS old
         FROM platform.courier_accounts a
         LEFT JOIN platform.courier_rate_reads r ON r.account_id = a.id
        GROUP BY a.id`,
      [REFRESH_HOURS],
    );
    const origins = await this.origins();
    // Atlas DZ's accounts: every shop's pickup wilaya; a shop's own account: its own only.
    const originsOf = (row: AccountRow) => {
      if (!row.seller_id) return origins;
      const own = shopOrigins.get(row.seller_id);
      return own === undefined ? [] : [own];
    };
    const due = all
      .filter(
        (row) =>
          row.old ||
          (row.status !== 'FAILED' &&
            row.provider !== 'ecotrack' &&
            originsOf(row).some((origin) => !row.done.includes(origin))),
      )
      .sort((a, b) => (a.synced_at?.getTime() ?? 0) - (b.synced_at?.getTime() ?? 0))
      .slice(0, 5);
    if (due.length === 0) return { read: 0 };
    let communes: CommuneRow[] | null = null;
    let read = 0;
    for (const row of due) {
      if (Date.now() >= deadline) break;
      const wanted = row.provider === 'ecotrack' ? [0] : originsOf(row);
      try {
        const account = this.account(row);
        let finished = true;
        for (const origin of wanted) {
          if (Date.now() >= deadline) {
            finished = false;
            break;
          }
          const { rows: state } = await this.pool.query<{
            pending: number[] | null;
            finished_at: Date | null;
            started_at: Date;
          }>(
            `SELECT pending, finished_at, started_at FROM platform.courier_rate_reads
              WHERE account_id = $1 AND from_wilaya = $2`,
            [row.id, origin],
          );
          const current = state[0];
          // Already read: during this refresh (all read again daily), or any time otherwise.
          if (
            current?.finished_at &&
            (!row.old || row.synced_at === null || current.finished_at > row.synced_at)
          )
            continue;
          const pending = current && current.finished_at === null ? current.pending : null;
          const stepResult =
            row.provider === 'ecotrack'
              ? await this.adapter(row.provider).rates(account, 0, null, deadline)
              : await this.adapter(row.provider).rates(account, origin, pending, deadline);
          communes ??= await this.communes();
          read += await this.store(row.id, origin, stepResult.fetched, communes);
          const done = stepResult.pending.length === 0;
          await this.pool.query(
            `INSERT INTO platform.courier_rate_reads (account_id, from_wilaya, pending, finished_at)
             VALUES ($1, $2, $3, CASE WHEN $4 THEN clock_timestamp() END)
             ON CONFLICT (account_id, from_wilaya) DO UPDATE SET pending = EXCLUDED.pending,
               finished_at = EXCLUDED.finished_at,
               started_at = CASE WHEN platform.courier_rate_reads.finished_at IS NOT NULL
                 THEN clock_timestamp() ELSE platform.courier_rate_reads.started_at END`,
            [row.id, origin, stepResult.pending, done],
          );
          if (!done) {
            finished = false;
            break;
          }
        }
        if (finished) {
          // Pickup wilayas no shop uses any more: their prices go.
          await this.pool.query(
            `DELETE FROM platform.courier_rates WHERE account_id = $1
               AND NOT (from_wilaya = ANY($2::smallint[]))`,
            [row.id, wanted],
          );
          await this.pool.query(
            `UPDATE platform.courier_accounts SET status = 'OK', failure = NULL,
               synced_at = clock_timestamp() WHERE id = $1`,
            [row.id],
          );
        }
      } catch (error) {
        const courierMessage = error instanceof CourierError ? error.courierMessage : null;
        const code = error instanceof CourierError ? error.code : 'UNAVAILABLE';
        await this.pool.query(
          `UPDATE platform.courier_accounts SET status = 'FAILED', failure = $2,
             synced_at = clock_timestamp() WHERE id = $1`,
          [row.id, (courierMessage ?? code).slice(0, 300)],
        );
      }
    }
    return { read };
  }

  /**
   * Shops collect cash on delivery (2026-12-10): each shop's own courier connection gets a twin
   * account owned by the shop (same sealed key, copied as is), refreshed when the shop
   * reconnects; twins of removed connections go.
   */
  private async syncShopAccounts() {
    await this.pool.query(
      `INSERT INTO platform.courier_accounts (provider, host, name, credentials, enabled,
         connected_by, seller_id, source_connected_at)
       SELECT sa.provider, sa.host,
         CASE WHEN sa.provider = 'yalidine' THEN 'Yalidine'
           ELSE upper(split_part(sa.host, '.', 1)) END,
         sa.credentials, true, sa.connected_by, sa.seller_id, sa.connected_at
       FROM sellers.courier_accounts sa
       LEFT JOIN platform.courier_accounts t ON t.seller_id = sa.seller_id
         AND t.provider = sa.provider AND t.host IS NOT DISTINCT FROM sa.host
       WHERE t.id IS NULL OR t.source_connected_at IS DISTINCT FROM sa.connected_at
       ON CONFLICT (coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid), provider,
         coalesce(host, ''))
       DO UPDATE SET credentials = EXCLUDED.credentials, name = EXCLUDED.name,
         source_connected_at = EXCLUDED.source_connected_at, status = 'NEW', failure = NULL,
         synced_at = NULL`,
    );
    await this.pool.query(
      `DELETE FROM platform.courier_accounts t WHERE t.seller_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM sellers.courier_accounts sa
           WHERE sa.seller_id = t.seller_id AND sa.provider = t.provider
             AND sa.host IS NOT DISTINCT FROM t.host)`,
    );
  }

  /** Each shop's pickup wilaya (courier numbering). */
  private async shopOrigins(): Promise<Map<string, number>> {
    const { rows } = await this.pool.query<{ id: string; code: string; wilaya_code: string }>(
      `SELECT s.id, c.code, w.code AS wilaya_code FROM sellers.sellers s
         JOIN locations.communes c ON c.id = s.pickup_commune_id
         JOIN locations.wilayas w ON w.id = c.wilaya_id`,
    );
    return new Map(rows.map((row) => [row.id, courierWilaya(row)]));
  }

  /** Writes one step's prices: per commune (matched by name) or per wilaya. */
  private async store(
    accountId: string,
    origin: number,
    fetched: Readonly<
      Record<
        string,
        {
          home: number | null;
          desk: number | null;
          communes: readonly { name: string; home: number | null; desk: number | null }[] | null;
        }
      >
    >,
    communes: readonly CommuneRow[],
  ): Promise<number> {
    let written = 0;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const [wilayaId, rate] of Object.entries(fetched)) {
        const wilaya = Number(wilayaId);
        if (!(wilaya >= 1 && wilaya <= 58)) continue;
        await client.query(
          `DELETE FROM platform.courier_rates WHERE account_id = $1 AND from_wilaya = $2
             AND to_wilaya = $3`,
          [accountId, origin, wilaya],
        );
        if (rate.communes === null) {
          await client.query(
            `INSERT INTO platform.courier_rates (account_id, from_wilaya, to_wilaya, home_minor, desk_minor)
             VALUES ($1, $2, $3, $4, $5)`,
            [accountId, origin, wilaya, dinarsToMinor(rate.home), dinarsToMinor(rate.desk)],
          );
          written += 1;
          continue;
        }
        // A name can match the same commune in more than one register: each gets the price.
        const byName = new Map<string, string[]>();
        for (const c of communes.filter((c) => courierWilaya(c) === wilaya)) {
          const key = communeKey(c.name);
          byName.set(key, [...(byName.get(key) ?? []), c.id]);
        }
        const ids: string[] = [];
        const homes: (number | null)[] = [];
        const desks: (number | null)[] = [];
        for (const item of rate.communes) {
          for (const id of byName.get(communeKey(item.name)) ?? []) {
            if (ids.includes(id)) continue;
            ids.push(id);
            homes.push(dinarsToMinor(item.home));
            desks.push(dinarsToMinor(item.desk));
          }
        }
        if (ids.length > 0) {
          await client.query(
            `INSERT INTO platform.courier_rates
               (account_id, from_wilaya, to_wilaya, commune_id, home_minor, desk_minor)
             SELECT $1, $2, $3, t.id, t.home, t.desk
               FROM unnest($4::uuid[], $5::int[], $6::int[]) AS t(id, home, desk)`,
            [accountId, origin, wilaya, ids, homes, desks],
          );
          written += ids.length;
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return written;
  }

  /** Destination commune with its courier wilaya, or null. */
  private async destination(communeId: string) {
    const { rows } = await this.pool.query<CommuneRow>(
      `SELECT c.id, c.code, c.name_fr AS name, w.code AS wilaya_code FROM locations.communes c
         JOIN locations.wilayas w ON w.id = c.wilaya_id WHERE c.id = $1`,
      [communeId],
    );
    return rows[0] ?? null;
  }

  /**
   * The ways each shop's parcel can reach this commune: every switched-on courier with fresh
   * prices from the shop's pickup wilaya, home and (where it has offices) office. A shop without
   * a pickup commune gets none: it delivers with its own rates.
   */
  public async options(
    destinationId: string,
    sellerIds: readonly string[],
  ): Promise<Record<string, DeliveryOption[]>> {
    const result: Record<string, DeliveryOption[]> = Object.fromEntries(
      sellerIds.map((id) => [id, []]),
    );
    const destination = await this.destination(destinationId);
    if (destination === null || sellerIds.length === 0) return result;
    const toWilaya = courierWilaya(destination);
    const fees = await this.fees();
    const { rows: sellers } = await this.pool.query<{
      id: string;
      code: string;
      wilaya_code: string;
    }>(
      `SELECT s.id, c.code, w.code AS wilaya_code FROM sellers.sellers s
         JOIN locations.communes c ON c.id = s.pickup_commune_id
         JOIN locations.wilayas w ON w.id = c.wilaya_id
        WHERE s.id = ANY($1::uuid[])`,
      [sellerIds],
    );
    for (const seller of sellers) {
      const fromWilaya = courierWilaya(seller);
      const { rows } = await this.pool.query<
        RateRow & { name: string; provider: PlatformProvider }
      >(
        `SELECT DISTINCT ON (a.id) a.id AS account_id, a.name, a.provider, r.home_minor, r.desk_minor
           FROM platform.courier_accounts a
           JOIN platform.courier_rates r ON r.account_id = a.id
          WHERE a.enabled AND a.status = 'OK' AND a.seller_id = $5
            AND a.synced_at > clock_timestamp() - make_interval(days => $4)
            AND r.from_wilaya IN ($1, 0) AND r.to_wilaya = $2
            AND (r.commune_id = $3 OR r.commune_id IS NULL)
          ORDER BY a.id, r.commune_id NULLS LAST, r.from_wilaya DESC`,
        [fromWilaya, toWilaya, destinationId, fees.staleDays, seller.id],
      );
      const options: DeliveryOption[] = [];
      for (const row of rows) {
        if (row.home_minor !== null)
          options.push({
            accountId: row.account_id,
            courier: row.name,
            mode: 'HOME',
            courierMinor: row.home_minor,
            ...finalPrice(row.home_minor, fees),
          });
        // Offices: Yalidine and Guepex (EcoTrack office parcels are not supported yet).
        if (row.desk_minor !== null && row.provider !== 'ecotrack')
          options.push({
            accountId: row.account_id,
            courier: row.name,
            mode: 'DESK',
            courierMinor: row.desk_minor,
            ...finalPrice(row.desk_minor, fees),
          });
      }
      result[seller.id] = options.sort((a, b) => a.priceMinor - b.priceMinor);
    }
    return result;
  }

  /**
   * Checkout: the current price of one choice (same rule as `options`), with the chosen office
   * for DESK (it must be one of the courier's offices in the customer's wilaya). Null: not
   * offered for this parcel any more.
   */
  public async price(request: {
    sellerId: string;
    destinationId: string;
    accountId: string;
    mode: 'HOME' | 'DESK';
    deskId: string | null;
  }) {
    const option = (await this.options(request.destinationId, [request.sellerId]))[
      request.sellerId
    ]?.find((o) => o.accountId === request.accountId && o.mode === request.mode);
    if (!option) return null;
    let desk: { id: string; name: string; address: string | null } | null = null;
    if (request.mode === 'DESK') {
      const destination = await this.destination(request.destinationId);
      if (!destination || !request.deskId) return null;
      const { rows } = await this.pool.query<{
        desk_key: string;
        name: string;
        address: string | null;
      }>(
        `SELECT desk_key, name, address FROM platform.courier_desks
          WHERE account_id = $1 AND desk_key = $2 AND to_wilaya = $3`,
        [request.accountId, request.deskId, courierWilaya(destination)],
      );
      const row = rows[0];
      if (!row) return null;
      desk = { id: row.desk_key, name: row.name, address: row.address };
    }
    return {
      name: option.courier,
      priceMinor: option.priceMinor,
      courierMinor: option.courierMinor,
      feeMinor: option.feeMinor,
      desk,
    };
  }

  /**
   * A courier's offices in the customer's wilaya, the customer's commune first. Read from the
   * courier when the kept list is missing or older than a week.
   */
  public async desks(accountId: string, destinationId: string) {
    const destination = await this.destination(destinationId);
    if (destination === null) throw new PlatformCourierError('NOT_FOUND');
    const wilaya = courierWilaya(destination);
    const { rows: accounts } = await this.pool.query<AccountRow>(
      `SELECT * FROM platform.courier_accounts WHERE id = $1 AND enabled AND provider <> 'ecotrack'`,
      [accountId],
    );
    const account = accounts[0];
    if (!account) throw new PlatformCourierError('NOT_FOUND');
    const fresh = await this.pool.query(
      `SELECT 1 FROM platform.courier_desks WHERE account_id = $1 AND to_wilaya = $2
         AND read_at > clock_timestamp() - make_interval(days => $3) LIMIT 1`,
      [accountId, wilaya, DESK_DAYS],
    );
    if (fresh.rowCount === 0) {
      // Keep the earlier list when the courier does not answer.
      const read: StopDesk[] | null = await this.adapter(account.provider)
        .stopDesks(this.account(account), String(wilaya).padStart(2, '0'))
        .catch(() => null);
      if (read !== null) {
        const communes = (await this.communes()).filter((c) => courierWilaya(c) === wilaya);
        const byName = new Map(communes.map((c) => [communeKey(c.name), c.id] as const));
        await this.pool.query(
          'DELETE FROM platform.courier_desks WHERE account_id = $1 AND to_wilaya = $2',
          [accountId, wilaya],
        );
        for (const desk of read)
          await this.pool.query(
            `INSERT INTO platform.courier_desks
               (account_id, desk_key, to_wilaya, commune_id, name, address)
             VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
            [
              accountId,
              desk.id,
              wilaya,
              byName.get(communeKey(desk.communeName)) ?? null,
              desk.name,
              desk.address?.slice(0, 300) ?? null,
            ],
          );
      }
    }
    const { rows } = await this.pool.query<{
      desk_key: string;
      name: string;
      address: string | null;
      commune_id: string | null;
      commune: string | null;
    }>(
      `SELECT d.desk_key, d.name, d.address, d.commune_id, c.name_fr AS commune
         FROM platform.courier_desks d LEFT JOIN locations.communes c ON c.id = d.commune_id
        WHERE d.account_id = $1 AND d.to_wilaya = $2
        ORDER BY (d.commune_id = $3) DESC NULLS LAST, d.name`,
      [accountId, wilaya, destinationId],
    );
    return rows.map((row) => ({
      id: row.desk_key,
      name: row.name,
      address: row.address,
      communeName: row.commune,
      inCommune: row.commune_id === destinationId,
    }));
  }

  /** Admin › Grille des prix: each courier's final price from one wilaya to each commune. */
  public async grid(fromWilaya: number, toWilaya: number) {
    const fees = await this.fees();
    const [accounts, communes] = await Promise.all([
      this.pool.query<{ id: string; name: string; provider: PlatformProvider }>(
        `SELECT id, name, provider FROM platform.courier_accounts
          WHERE status <> 'FAILED' AND seller_id IS NULL ORDER BY connected_at`,
      ),
      this.communes(),
    ]);
    const here = communes
      .filter((c) => courierWilaya(c) === toWilaya)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const { rows } = await this.pool.query<RateRow & { commune_id: string | null }>(
      `SELECT account_id, commune_id, home_minor, desk_minor FROM platform.courier_rates
        WHERE from_wilaya IN ($1, 0) AND to_wilaya = $2`,
      [fromWilaya, toWilaya],
    );
    const price = (value: number | null) =>
      value === null ? null : finalPrice(value, fees).priceMinor;
    return {
      fees,
      couriers: accounts.rows.map((a) => ({
        id: a.id,
        name: a.name,
        offices: a.provider !== 'ecotrack',
      })),
      communes: here.map((commune) => ({
        id: commune.id,
        name: commune.name,
        prices: accounts.rows.map((account) => {
          const row =
            rows.find((r) => r.account_id === account.id && r.commune_id === commune.id) ??
            rows.find((r) => r.account_id === account.id && r.commune_id === null);
          return {
            accountId: account.id,
            homeMinor: price(row?.home_minor ?? null),
            deskMinor: account.provider === 'ecotrack' ? null : price(row?.desk_minor ?? null),
          };
        }),
      })),
    };
  }

  private async audit(
    staffId: string,
    action: string,
    id: string,
    after: object,
    correlationId: string,
  ) {
    await this.pool.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, after_data)
       VALUES ('staff', $1, '{"type":"GLOBAL"}', $2, 'SUCCEEDED', 'courier_account', $3, $4, $5)`,
      [staffId, action, id, correlationId, JSON.stringify(after)],
    );
  }
}
