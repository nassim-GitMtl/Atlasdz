import { createHash, randomUUID } from 'node:crypto';
import {
  CorrelationIdSchema,
  DeliveryDestinationSchema,
  EventEnvelopeSchema,
  SellerDeliveryRateSchema,
  SetSellerDeliveryRateInputSchema,
  SetAllWilayaRatesInputSchema,
  type SetAllWilayaRatesInput,
  UuidSchema,
  type DeliveryDays,
  type DeliveryDestination,
  type SellerDeliveryRate,
  type SetSellerDeliveryRateInput,
  type FreeShipping,
} from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';
import { readReferenceDeliveryTargets } from './reference-destinations.js';

export const SYNTHETIC_DELIVERY_IDS = Object.freeze({
  dataset: '80000000-0000-4000-8000-000000000001',
  wilaya: '80000000-0000-4000-8000-000000000002',
  destinations: [
    '80000000-0000-4000-8000-000000000003',
    '80000000-0000-4000-8000-000000000004',
  ] as const,
});
const fixtureDestinations = [
  {
    id: SYNTHETIC_DELIVERY_IDS.destinations[0],
    code: 'TEST-A',
    name: { fr: 'Destination fictive A', ar: 'وجهة تجريبية أ' },
  },
  {
    id: SYNTHETIC_DELIVERY_IDS.destinations[1],
    code: 'TEST-B',
    name: { fr: 'Destination fictive B', ar: 'وجهة تجريبية ب' },
  },
];
const sourceHash = createHash('sha256').update(JSON.stringify(fixtureDestinations)).digest('hex');
const sourceReference = 'urn:atlas:synthetic-shipping:no-geographic-authority:v1';
const sourceName = 'Atlas synthetic shipping fixtures — not Algerian location data';
export class DeliveryWriteError extends Error {
  constructor(
    readonly code: 'CHECKOUT_DISABLED' | 'DELIVERY_UNAVAILABLE' | 'DELIVERY_CONFLICT' | 'FORBIDDEN',
  ) {
    super(code);
    this.name = 'DeliveryWriteError';
  }
}
/**
 * `preview`: delivery settings with checkout off (the online test copy). Any seller may set its
 * rates there, demo or real, since no order can be placed.
 */
export type DeliverySettingsMode = 'local' | 'test' | 'live' | 'preview';
function enabled(environment: string | null): void {
  if (
    environment !== 'local' &&
    environment !== 'test' &&
    environment !== 'live' &&
    environment !== 'preview'
  )
    throw new DeliveryWriteError('CHECKOUT_DISABLED');
}
async function tx<T>(pool: Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  let broken = false;
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    db.release(broken);
  }
}
// Never activate the synthetic dataset as the authoritative Algerian location source.
export async function seedSyntheticDeliveryDestinations(
  pool: Pool,
  environment: string,
): Promise<void> {
  enabled(environment);
  await tx(pool, async (db) => {
    await db.query(
      `INSERT INTO locations.dataset_versions(id,version_code,source_name,source_reference,source_sha256,is_active)
      VALUES($1,'atlas-synthetic-shipping-v1',$2,$3,$4,false) ON CONFLICT DO NOTHING`,
      [SYNTHETIC_DELIVERY_IDS.dataset, sourceName, sourceReference, sourceHash],
    );
    const dataset = await db.query(
      `SELECT 1 FROM locations.dataset_versions WHERE id=$1
      AND version_code='atlas-synthetic-shipping-v1' AND source_name=$2 AND source_reference=$3
      AND source_sha256=$4 AND NOT is_active FOR UPDATE`,
      [SYNTHETIC_DELIVERY_IDS.dataset, sourceName, sourceReference, sourceHash],
    );
    if (dataset.rowCount !== 1) throw new Error('Synthetic delivery dataset provenance conflict');
    await db.query(
      `INSERT INTO locations.wilayas(id,dataset_version_id,code,name_fr,name_ar)
      VALUES($1,$2,'00','Wilaya fictive sans réalité géographique','ولاية تجريبية غير حقيقية') ON CONFLICT DO NOTHING`,
      [SYNTHETIC_DELIVERY_IDS.wilaya, SYNTHETIC_DELIVERY_IDS.dataset],
    );
    const wilaya = await db.query(
      `SELECT 1 FROM locations.wilayas WHERE id=$1 AND dataset_version_id=$2
      AND code='00' AND name_fr='Wilaya fictive sans réalité géographique'
      AND name_ar='ولاية تجريبية غير حقيقية' AND is_active FOR SHARE`,
      [SYNTHETIC_DELIVERY_IDS.wilaya, SYNTHETIC_DELIVERY_IDS.dataset],
    );
    if (wilaya.rowCount !== 1) throw new Error('Synthetic delivery wilaya conflict');
    for (const destination of fixtureDestinations) {
      await db.query(
        `INSERT INTO locations.communes(id,dataset_version_id,wilaya_id,code,name_fr,name_ar)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
        [
          destination.id,
          SYNTHETIC_DELIVERY_IDS.dataset,
          SYNTHETIC_DELIVERY_IDS.wilaya,
          destination.code,
          destination.name.fr,
          destination.name.ar,
        ],
      );
      const row = await db.query(
        `SELECT 1 FROM locations.communes WHERE id=$1 AND dataset_version_id=$2
        AND wilaya_id=$3 AND code=$4 AND name_fr=$5 AND name_ar=$6 AND is_active FOR SHARE`,
        [
          destination.id,
          SYNTHETIC_DELIVERY_IDS.dataset,
          SYNTHETIC_DELIVERY_IDS.wilaya,
          destination.code,
          destination.name.fr,
          destination.name.ar,
        ],
      );
      if (row.rowCount !== 1) throw new Error('Synthetic delivery destination conflict');
    }
  });
}
export async function readSyntheticDestinations(
  db: Pool | PoolClient,
): Promise<DeliveryDestination[]> {
  const rows = await db.query<{ id: string; code: string; name_fr: string; name_ar: string }>(
    `SELECT c.id,c.code,c.name_fr,c.name_ar FROM locations.communes c
     JOIN locations.wilayas w ON w.id=c.wilaya_id AND w.dataset_version_id=c.dataset_version_id
     JOIN locations.dataset_versions d ON d.id=c.dataset_version_id
     WHERE c.id=ANY($1::uuid[]) AND c.dataset_version_id=$2 AND c.is_active AND w.is_active
     AND w.id=$3 AND d.source_reference=$4 AND d.source_sha256=$5 AND NOT d.is_active
     ORDER BY c.code FOR SHARE OF c,w,d`,
    [
      SYNTHETIC_DELIVERY_IDS.destinations,
      SYNTHETIC_DELIVERY_IDS.dataset,
      SYNTHETIC_DELIVERY_IDS.wilaya,
      sourceReference,
      sourceHash,
    ],
  );
  return rows.rows.map((row) => {
    const fixture = fixtureDestinations.find((entry) => entry.id === row.id);
    if (
      !fixture ||
      row.code !== fixture.code ||
      row.name_fr !== fixture.name.fr ||
      row.name_ar !== fixture.name.ar
    )
      throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
    return DeliveryDestinationSchema.parse({
      id: row.id,
      code: row.code,
      datasetVersionId: SYNTHETIC_DELIVERY_IDS.dataset,
      name: { fr: row.name_fr, ar: row.name_ar },
      dataClass: 'synthetic',
    });
  });
}
export async function readSellerDeliveryRates(
  db: Pool | PoolClient,
  sellerId: string,
): Promise<SellerDeliveryRate[]> {
  const destinations = [
    ...(await readSyntheticDestinations(db)),
    ...(await readReferenceDeliveryTargets(db)),
  ];
  const byId = new Map(destinations.map((d) => [d.id, d]));
  const result = await db.query<{
    id: string;
    seller_id: string;
    commune_id: string;
    row_version: number;
    enabled: boolean;
    shipping_fee_minor: number;
    cod_collector: string;
    updated_at: Date;
    use_wilaya_rate: boolean;
    delivery_min_days: number | null;
    delivery_max_days: number | null;
    stop_desk_fee_minor: number | null;
  }>(
    `SELECT id,seller_id,commune_id,row_version,enabled,shipping_fee_minor,cod_collector,updated_at,use_wilaya_rate,delivery_min_days,delivery_max_days,NULL::integer AS stop_desk_fee_minor FROM sellers.delivery_rates WHERE seller_id=$1 AND commune_id=ANY($2::uuid[])
     UNION ALL SELECT id,seller_id,wilaya_id,row_version,enabled,shipping_fee_minor,cod_collector,updated_at,false,delivery_min_days,delivery_max_days,stop_desk_fee_minor FROM sellers.wilaya_delivery_rates WHERE seller_id=$1 AND wilaya_id=ANY($2::uuid[]) ORDER BY commune_id`,
    [sellerId, destinations.map((d) => d.id)],
  );
  return result.rows.map((row) =>
    SellerDeliveryRateSchema.parse({
      id: row.id,
      sellerId: row.seller_id,
      destination: byId.get(row.commune_id),
      version: row.row_version,
      enabled: row.enabled,
      shippingFeeMinor: row.shipping_fee_minor,
      codCollector: row.cod_collector,
      updatedAt: row.updated_at.toISOString(),
      ...(row.use_wilaya_rate ? { useWilayaRate: true } : {}),
      deliveryDays:
        row.delivery_min_days === null || row.delivery_max_days === null
          ? null
          : { min: row.delivery_min_days, max: row.delivery_max_days },
      ...(row.stop_desk_fee_minor === null ? {} : { stopDeskFeeMinor: row.stop_desk_fee_minor }),
    }),
  );
}
/** Shoppers' places: synthetic ones, then the register's communes by wilaya and code. */
function deliveryDestinationsFrom(
  synthetic: readonly DeliveryDestination[],
  reference: readonly DeliveryDestination[],
) {
  return [
    ...synthetic,
    ...reference
      .filter((d) => d.kind === 'COMMUNE')
      .sort(
        (a, b) =>
          (a.wilaya?.code ?? '').localeCompare(b.wilaya?.code ?? '') ||
          a.code.localeCompare(b.code),
      ),
  ];
}
export async function readDeliveryDestinations(db: Pool | PoolClient) {
  return deliveryDestinationsFrom(
    await readSyntheticDestinations(db),
    await readReferenceDeliveryTargets(db),
  );
}
/** What the delivery rule needs from a saved rate. */
type RateLike = {
  readonly destination: Pick<DeliveryDestination, 'id' | 'kind'>;
  readonly enabled: boolean;
  readonly useWilayaRate?: boolean | undefined;
};
type RateIndex<R> = { readonly own: Map<string, R>; readonly wilayas: Map<string, R> };
/** A shop's saved rates by place; the first one wins when a place is listed twice. */
function indexRates<R extends RateLike>(rates: readonly R[]): RateIndex<R> {
  const own = new Map<string, R>();
  const wilayas = new Map<string, R>();
  for (const rate of rates) {
    if (!own.has(rate.destination.id)) own.set(rate.destination.id, rate);
    if (rate.destination.kind === 'WILAYA' && !wilayas.has(rate.destination.id))
      wilayas.set(rate.destination.id, rate);
  }
  return { own, wilayas };
}
/** A seller's rate to one destination, from its saved rates: the checkout rule, in one place. */
function rateIn<R extends RateLike>(destination: DeliveryDestination, index: RateIndex<R>) {
  const own = index.own.get(destination.id);
  if (own && !own.useWilayaRate) return own;
  // A wilaya rate is never inherited implicitly. Every commune starts disabled and only follows
  // the wilaya after the seller explicitly saves that choice for the commune.
  if (!own?.useWilayaRate) return undefined;
  const inherited = destination.wilaya ? index.wilayas.get(destination.wilaya.id) : undefined;
  return inherited ? { ...inherited, destination } : undefined;
}
function rateFor(destination: DeliveryDestination, rates: readonly SellerDeliveryRate[]) {
  return rateIn(destination, indexRates(rates));
}
/** The places a shop's saved rates deliver to now, by the checkout rule. */
export function coveredDestinations(
  communes: readonly DeliveryDestination[],
  rates: readonly RateLike[],
): string[] {
  const index = indexRates(rates);
  return communes.filter((d) => rateIn(d, index)?.enabled).map((d) => d.id);
}
export async function resolveSellerDeliveryRate(
  db: Pool | PoolClient,
  sellerId: string,
  destinationId: string,
) {
  const destination = (await readDeliveryDestinations(db)).find((d) => d.id === destinationId);
  if (!destination) return undefined;
  return rateFor(destination, await readSellerDeliveryRates(db, sellerId));
}
/**
 * The communes each seller delivers to now (same rule as checkout), so shoppers are only
 * offered places where an order can be placed. Without sellers: every open approved shop.
 */
export async function readDeliveryCoverage(
  db: Pool | PoolClient,
  sellerIds?: readonly string[],
): Promise<{ sellerId: string; destinationIds: string[] }[]> {
  const ids =
    sellerIds ??
    (
      await db.query<{ id: string }>(
        // IN, not EXISTS: under OR, EXISTS re-read every rate once per shop (162 ms for 10 shops
        // in production, 2026-12-23); IN reads the enabled rates once (21 ms).
        `SELECT s.id FROM sellers.sellers s WHERE s.status = 'APPROVED' AND s.closed_at IS NULL
           AND (s.id IN (SELECT r.seller_id FROM sellers.delivery_rates r WHERE r.enabled)
             OR s.id IN (SELECT w.seller_id FROM sellers.wilaya_delivery_rates w WHERE w.enabled))
         ORDER BY s.id LIMIT 500`,
      )
    ).rows.map((row) => row.id);
  if (ids.length === 0) return [];
  // The places once, then every shop's rates in one query (it was a few queries per shop).
  const synthetic = await readSyntheticDestinations(db);
  const reference = await readReferenceDeliveryTargets(db);
  const places = new Map([...synthetic, ...reference].map((d) => [d.id, d]));
  // Communes (synthetic test destinations carry no kind).
  const communes = deliveryDestinationsFrom(synthetic, reference).filter(
    (d) => d.kind !== 'WILAYA',
  );
  const { rows } = await db.query<{
    seller_id: string;
    destination_id: string;
    enabled: boolean;
    use_wilaya_rate: boolean;
  }>(
    `SELECT seller_id,commune_id AS destination_id,enabled,use_wilaya_rate FROM sellers.delivery_rates WHERE seller_id=ANY($1::uuid[])
     UNION ALL SELECT seller_id,wilaya_id,enabled,false FROM sellers.wilaya_delivery_rates WHERE seller_id=ANY($1::uuid[]) ORDER BY destination_id`,
    [ids],
  );
  const rates = new Map<string, RateLike[]>();
  for (const row of rows) {
    const destination = places.get(row.destination_id);
    // A place no longer offered counts for nothing, as at checkout.
    if (!destination) continue;
    const list = rates.get(row.seller_id) ?? [];
    list.push({ destination, enabled: row.enabled, useWilayaRate: row.use_wilaya_rate });
    rates.set(row.seller_id, list);
  }
  return ids.map((sellerId) => ({
    sellerId,
    destinationIds: coveredDestinations(communes, rates.get(sellerId) ?? []),
  }));
}
/**
 * Stop desk to a destination: the seller's wilaya rate, enabled and offering it (an office price,
 * or free shipping that covers the office), priced at its stop desk fee (a commune's own home-delivery settings do not apply to the courier's office).
 */
export async function resolveSellerStopDesk(
  db: Pool | PoolClient,
  sellerId: string,
  destinationId: string,
) {
  const destination = (await readDeliveryDestinations(db)).find((d) => d.id === destinationId);
  if (!destination?.wilaya) return undefined;
  const wilaya = (await readSellerDeliveryRates(db, sellerId)).find(
    (r) => r.destination.kind === 'WILAYA' && r.destination.id === destination.wilaya?.id,
  );
  if (!wilaya?.enabled) return undefined;
  if (wilaya.stopDeskFeeMinor !== undefined)
    return { ...wilaya, destination, shippingFeeMinor: wilaya.stopDeskFeeMinor };
  // Free shipping that covers the office offers the office (owner, 2026-12-23: « when one of
  // items has free shipping, it wont let u send to office »): the shop chose it but left its
  // office price empty. Until the free amount is reached, the shop's price for the wilaya applies.
  const free = await db.query(
    `SELECT 1 FROM sellers.free_shipping WHERE seller_id = $1 AND enabled
       AND modes IN ('BOTH', 'DESK')
       AND sellers.free_shipping_covers(wilaya_ids, commune_ids, $2::uuid, $3::uuid)`,
    [sellerId, destination.wilaya.id, destination.id],
  );
  return free.rowCount ? { ...wilaya, destination } : undefined;
}
/** The shop's free shipping when it covers this place, whatever the amount spent. */
export async function resolveFreeShipping(
  db: Pool | PoolClient,
  sellerId: string,
  destination: DeliveryDestination,
): Promise<{ minSubtotalMinor: number; modes: FreeShipping['modes'] } | undefined> {
  const row = (
    await db.query<{ min: string; modes: FreeShipping['modes'] }>(
      `SELECT min_subtotal_minor AS min, modes FROM sellers.free_shipping
       WHERE seller_id = $1 AND enabled
         AND sellers.free_shipping_covers(wilaya_ids, commune_ids, $2::uuid, $3::uuid)`,
      [
        sellerId,
        destination.kind === 'WILAYA' ? destination.id : (destination.wilaya?.id ?? null),
        destination.id,
      ],
    )
  ).rows[0];
  return row && { minSubtotalMinor: Number(row.min), modes: row.modes };
}
/**
 * Free at the office: a client who prefers home pays only the difference (owner, 2026-12-24).
 * Without an office price there is no difference to work out: home keeps its price.
 */
export const homeDifferenceMinor = (homeMinor: number, deskMinor: number | undefined) =>
  deskMinor === undefined ? homeMinor : Math.max(0, homeMinor - deskMinor);
const sameDays = (a: DeliveryDays | null, b: DeliveryDays | null) =>
  a === null || b === null ? a === b : a.min === b.min && a.max === b.max;
/** Prices imported from a seller's courier, as planned by the API (minor units). */
export interface SellerRatePlan {
  readonly wilayas: readonly {
    readonly destinationId: string;
    readonly enabled: boolean;
    readonly feeMinor: number;
    readonly deskMinor: number | null;
  }[];
  readonly communes: readonly {
    readonly destinationId: string;
    readonly enabled: boolean;
    readonly feeMinor: number;
    readonly useWilayaRate: boolean;
  }[];
}
export interface RatePlanSource {
  readonly provider: string;
  readonly fromWilaya: string;
  readonly importId: string;
  readonly summary: Readonly<Record<string, number>>;
}
const fee = (value: number) =>
  Number.isInteger(value) && value >= 0 && value <= 2_000_000_000 ? value : null;
export class PostgresDeliveryRepository {
  constructor(
    private readonly pool: Pool,
    private readonly environment: DeliverySettingsMode | null = null,
  ) {}
  async listDestinations() {
    enabled(this.environment);
    return readDeliveryDestinations(this.pool);
  }
  /** Same resolution as checkout (commune rate, else the wilaya rate) for each seller. */
  async sellerFees(destinationId: string, sellerIds: readonly string[]) {
    enabled(this.environment);
    const id = UuidSchema.parse(destinationId);
    const destination = (await readDeliveryDestinations(this.pool)).find((d) => d.id === id);
    if (!destination) throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
    return Promise.all(
      sellerIds.map(async (sellerId) => {
        const rate = await resolveSellerDeliveryRate(this.pool, UuidSchema.parse(sellerId), id);
        const desk = await resolveSellerStopDesk(this.pool, UuidSchema.parse(sellerId), id);
        // Only when offered (older clients see the same reply as before).
        const stopDesk = desk ? { stopDeskFeeMinor: desk.shippingFeeMinor } : {};
        // The shop's free shipping when this destination qualifies (owner, 2026-12-12).
        const free = await resolveFreeShipping(this.pool, sellerId, destination);
        const freeShipping = free
          ? {
              freeShipping: {
                ...free,
                ...(free.modes === 'DESK' && rate?.enabled
                  ? {
                      homeFeeMinor: homeDifferenceMinor(
                        rate.shippingFeeMinor,
                        desk?.stopDeskFeeMinor,
                      ),
                    }
                  : {}),
              },
            }
          : {};
        return rate?.enabled
          ? {
              sellerId,
              available: true,
              shippingFeeMinor: rate.shippingFeeMinor,
              deliveryDays: rate.deliveryDays ?? null,
              ...stopDesk,
              ...freeShipping,
            }
          : { sellerId, available: false, shippingFeeMinor: null, ...stopDesk, ...freeShipping };
      }),
    );
  }
  async listSellerRates(sellerId: string) {
    enabled(this.environment);
    UuidSchema.parse(sellerId);
    return readSellerDeliveryRates(this.pool, sellerId);
  }
  async coverage(sellerIds?: readonly string[]) {
    enabled(this.environment);
    sellerIds?.forEach((id) => UuidSchema.parse(id));
    return readDeliveryCoverage(this.pool, sellerIds);
  }
  /**
   * « Même prix partout » (livraison simple, 2026-12-22): both fees for every wilaya, written
   * as the shop's own per-wilaya changes (checked and audited one by one). A wilaya switched off
   * stays off and keeps its cash collector; a new one is switched on with the shop collecting.
   * Commune prices are not touched. Unchanged wilayas are skipped, so a retry finishes the rest.
   */
  async setAllWilayaRates(
    sellerId: string,
    actorId: string,
    raw: SetAllWilayaRatesInput,
    correlationId: string,
  ) {
    enabled(this.environment);
    UuidSchema.parse(sellerId);
    const input = SetAllWilayaRatesInputSchema.parse(raw);
    const wilayas = (await readReferenceDeliveryTargets(this.pool)).filter(
      (d) => d.kind === 'WILAYA',
    );
    const current = await readSellerDeliveryRates(this.pool, sellerId);
    for (const wilaya of wilayas) {
      const previous = current.find((r) => r.destination.id === wilaya.id);
      if (
        previous &&
        previous.shippingFeeMinor === input.homeFeeMinor &&
        (previous.stopDeskFeeMinor ?? null) === input.deskFeeMinor
      )
        continue;
      await this.setSellerRate(
        sellerId,
        actorId,
        wilaya.id,
        {
          expectedVersion: previous?.version ?? 0,
          enabled: previous?.enabled ?? true,
          shippingFeeMinor: input.homeFeeMinor,
          codCollector: previous?.codCollector ?? 'SELLER',
          stopDeskFeeMinor: input.deskFeeMinor,
        },
        correlationId,
      );
    }
    return readSellerDeliveryRates(this.pool, sellerId);
  }
  async setSellerRate(
    sellerId: string,
    actorId: string,
    destinationId: string,
    raw: SetSellerDeliveryRateInput,
    correlationId: string,
    /** Staff changing a shop's price from Admin are recorded as staff. */
    actorType: 'seller_user' | 'staff' = 'seller_user',
  ) {
    enabled(this.environment);
    [sellerId, actorId, destinationId].forEach((value) => UuidSchema.parse(value));
    CorrelationIdSchema.parse(correlationId);
    const input = SetSellerDeliveryRateInputSchema.parse(raw);
    return tx(this.pool, async (db) => {
      // Shared lock order with checkout: seller before rates/offers.
      const seller = await db.query<{ status: string; is_synthetic: boolean }>(
        'SELECT status,is_synthetic FROM sellers.sellers WHERE id=$1 FOR UPDATE',
        [sellerId],
      );
      // An approved shop, or one awaiting review preparing its delivery before approval; never a
      // suspended or refused one. Synthetic sellers configure rates only in LOCAL/TEST, live
      // sellers only in live mode (preview: either, as nothing can be ordered there).
      const status = seller.rows[0]?.status;
      if (
        (status !== 'APPROVED' && status !== 'PENDING_REVIEW') ||
        (this.environment !== 'preview' &&
          seller.rows[0]?.is_synthetic !== (this.environment !== 'live'))
      )
        throw new DeliveryWriteError('FORBIDDEN');
      const destinations = [
        ...(await readSyntheticDestinations(db)),
        ...(await readReferenceDeliveryTargets(db)),
      ];
      const destination = destinations.find((d) => d.id === destinationId);
      if (!destination) throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
      if (input.useWilayaRate && !destination.wilaya)
        throw new DeliveryWriteError('DELIVERY_CONFLICT');
      const wilaya = destination.kind === 'WILAYA';
      const table = wilaya ? 'sellers.wilaya_delivery_rates' : 'sellers.delivery_rates';
      const column = wilaya ? 'wilaya_id' : 'commune_id';
      const previous = (await readSellerDeliveryRates(db, sellerId)).find(
        (r) => r.destination.id === destinationId,
      );
      // Omitted days keep what the seller stated before (older clients send none).
      const days =
        input.deliveryDays === undefined ? (previous?.deliveryDays ?? null) : input.deliveryDays;
      // Stop desk is offered per wilaya; omitted keeps the stored fee, null stops offering it.
      if (!wilaya && input.stopDeskFeeMinor !== undefined && input.stopDeskFeeMinor !== null)
        throw new DeliveryWriteError('DELIVERY_CONFLICT');
      const stopDesk =
        input.stopDeskFeeMinor === undefined
          ? (previous?.stopDeskFeeMinor ?? null)
          : input.stopDeskFeeMinor;
      const same =
        previous &&
        previous.enabled === input.enabled &&
        previous.shippingFeeMinor === input.shippingFeeMinor &&
        previous.codCollector === input.codCollector &&
        Boolean(previous.useWilayaRate) === Boolean(input.useWilayaRate) &&
        sameDays(previous.deliveryDays ?? null, days) &&
        (previous.stopDeskFeeMinor ?? null) === (wilaya ? stopDesk : null);
      if (previous?.version === input.expectedVersion + 1 && same) return previous;
      if ((previous?.version ?? 0) !== input.expectedVersion)
        throw new DeliveryWriteError('DELIVERY_CONFLICT');
      if (previous) {
        await db.query(
          `UPDATE ${table} SET enabled=$2,shipping_fee_minor=$3,cod_collector=$4,
          delivery_min_days=$5,delivery_max_days=$6,
          ${wilaya ? 'stop_desk_fee_minor=$7,' : 'use_wilaya_rate=$7,'}
          row_version=row_version+1,updated_at=date_trunc('milliseconds',clock_timestamp()) WHERE id=$1`,
          [
            previous.id,
            input.enabled,
            input.shippingFeeMinor,
            input.codCollector,
            days?.min ?? null,
            days?.max ?? null,
            wilaya ? stopDesk : (input.useWilayaRate ?? false),
          ],
        );
      } else {
        await db.query(
          `INSERT INTO ${table}(seller_id,${column},enabled,shipping_fee_minor,cod_collector,
          delivery_min_days,delivery_max_days,${wilaya ? 'stop_desk_fee_minor' : 'use_wilaya_rate'})
          VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            sellerId,
            destinationId,
            input.enabled,
            input.shippingFeeMinor,
            input.codCollector,
            days?.min ?? null,
            days?.max ?? null,
            wilaya ? stopDesk : (input.useWilayaRate ?? false),
          ],
        );
      }
      const saved = (await readSellerDeliveryRates(db, sellerId)).find(
        (r) => r.destination.id === destinationId,
      );
      if (!saved) throw new Error('Saved delivery rate missing');
      const event = EventEnvelopeSchema.parse({
        eventId: randomUUID(),
        eventType: 'seller_delivery.changed',
        eventVersion: 1,
        occurredAt: saved.updatedAt,
        producer: 'atlas-api',
        aggregateType: 'seller_delivery_rate',
        aggregateId: saved.id,
        aggregateVersion: saved.version,
        correlationId,
        causationId: null,
        actor: { type: actorType, id: actorId },
        data: {
          sellerId,
          destinationId,
          rateId: saved.id,
          enabled: saved.enabled,
          dataClass: destination.dataClass,
        },
      });
      await db.query(
        `INSERT INTO platform.audit_events(occurred_at,actor_type,actor_id,scope_snapshot,action,outcome,
        entity_type,entity_id,entity_version,correlation_id,after_data) VALUES($1,'${actorType}',$2,$3,
        'seller_delivery.changed','SUCCEEDED','seller_delivery_rate',$4,$5,$6,$7)`,
        [
          event.occurredAt,
          actorId,
          JSON.stringify(
            actorType === 'staff' ? { type: 'GLOBAL' } : { type: 'SELLER', id: sellerId },
          ),
          saved.id,
          saved.version,
          correlationId,
          JSON.stringify(saved),
        ],
      );
      await db.query(
        `INSERT INTO platform.outbox_events(event_id,event_type,event_version,producer,aggregate_type,
        aggregate_id,aggregate_version,payload,actor_type,actor_id,correlation_id,occurred_at)
        VALUES($1,'seller_delivery.changed',1,'atlas-api','seller_delivery_rate',$2,$3,$4,'${actorType}',$5,$6,$7)`,
        [
          event.eventId,
          saved.id,
          saved.version,
          JSON.stringify(event.data),
          actorId,
          correlationId,
          event.occurredAt,
        ],
      );
      return saved;
    });
  }
  /**
   * Applies a courier price import in one transaction: wilaya rates (home and stop desk), and
   * commune rows only where they differ from the wilaya (own price, switched off) or already
   * exist. Delivery days and the cash collector of existing rows are kept; new rows say the
   * seller's courier collects the cash. One audit entry for the import.
   */
  async applySellerRatePlan(
    sellerId: string,
    actorId: string,
    plan: SellerRatePlan,
    source: RatePlanSource,
    correlationId: string,
  ) {
    enabled(this.environment);
    [sellerId, actorId, source.importId].forEach((value) => UuidSchema.parse(value));
    CorrelationIdSchema.parse(correlationId);
    for (const row of [...plan.wilayas, ...plan.communes])
      if (fee(row.feeMinor) === null) throw new DeliveryWriteError('DELIVERY_CONFLICT');
    return tx(this.pool, async (db) => {
      const seller = await db.query<{ status: string; is_synthetic: boolean }>(
        'SELECT status,is_synthetic FROM sellers.sellers WHERE id=$1 FOR UPDATE',
        [sellerId],
      );
      const status = seller.rows[0]?.status;
      if (
        (status !== 'APPROVED' && status !== 'PENDING_REVIEW') ||
        (this.environment !== 'preview' &&
          seller.rows[0]?.is_synthetic !== (this.environment !== 'live'))
      )
        throw new DeliveryWriteError('FORBIDDEN');
      const kinds = new Map((await readReferenceDeliveryTargets(db)).map((d) => [d.id, d.kind]));
      const previous = new Map(
        (await readSellerDeliveryRates(db, sellerId)).map((r) => [r.destination.id, r]),
      );
      let changed = 0;
      for (const row of plan.wilayas) {
        if (kinds.get(row.destinationId) !== 'WILAYA')
          throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
        const before = previous.get(row.destinationId);
        if (
          before &&
          before.enabled === row.enabled &&
          before.shippingFeeMinor === row.feeMinor &&
          (before.stopDeskFeeMinor ?? null) === row.deskMinor
        )
          continue;
        changed += 1;
        if (before)
          await db.query(
            `UPDATE sellers.wilaya_delivery_rates SET enabled=$2,shipping_fee_minor=$3,
            stop_desk_fee_minor=$4,row_version=row_version+1,
            updated_at=date_trunc('milliseconds',clock_timestamp()) WHERE id=$1`,
            [before.id, row.enabled, row.feeMinor, row.deskMinor],
          );
        else
          await db.query(
            `INSERT INTO sellers.wilaya_delivery_rates(seller_id,wilaya_id,enabled,shipping_fee_minor,
            cod_collector,stop_desk_fee_minor) VALUES($1,$2,$3,$4,'SELLER_COURIER',$5)`,
            [sellerId, row.destinationId, row.enabled, row.feeMinor, row.deskMinor],
          );
      }
      for (const row of plan.communes) {
        if (kinds.get(row.destinationId) !== 'COMMUNE')
          throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
        const before = previous.get(row.destinationId);
        // Keep an explicit row when a commune follows its wilaya: absence means disabled.
        if (
          before &&
          before.enabled === row.enabled &&
          before.shippingFeeMinor === row.feeMinor &&
          Boolean(before.useWilayaRate) === row.useWilayaRate
        )
          continue;
        changed += 1;
        if (before)
          await db.query(
            `UPDATE sellers.delivery_rates SET enabled=$2,shipping_fee_minor=$3,use_wilaya_rate=$4,
            row_version=row_version+1,updated_at=date_trunc('milliseconds',clock_timestamp())
            WHERE id=$1`,
            [before.id, row.enabled, row.feeMinor, row.useWilayaRate],
          );
        else
          await db.query(
            `INSERT INTO sellers.delivery_rates(seller_id,commune_id,enabled,shipping_fee_minor,
            cod_collector,use_wilaya_rate) VALUES($1,$2,$3,$4,'SELLER_COURIER',$5)`,
            [sellerId, row.destinationId, row.enabled, row.feeMinor, row.useWilayaRate],
          );
      }
      await db.query(
        `INSERT INTO platform.audit_events(actor_type,actor_id,scope_snapshot,action,outcome,
        entity_type,entity_id,correlation_id,after_data) VALUES('seller_user',$1,$2,
        'seller_delivery.imported','SUCCEEDED','seller',$3,$4,$5)`,
        [
          actorId,
          JSON.stringify({ type: 'SELLER', id: sellerId }),
          sellerId,
          correlationId,
          JSON.stringify({
            provider: source.provider,
            fromWilaya: source.fromWilaya,
            importId: source.importId,
            changed,
            ...source.summary,
          }),
        ],
      );
      return { changed };
    });
  }
}
