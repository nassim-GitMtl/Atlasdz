import { randomUUID } from 'node:crypto';
import {
  CheckoutQuoteSchema,
  CorrelationIdSchema,
  CustomerOrderSchema,
  DeliveryContactSchema,
  DeliveryModeSchema,
  EventEnvelopeSchema,
  SellerOrderSchema,
  SellerOrderSnapshotSchema,
  CreateShopOrderInputSchema,
  EditSellerOrderInputSchema,
  type CreateShopOrderInput,
  type EditSellerOrderInput,
  type ShopDiscountInput,
  SellerLegalSchema,
  SellerRejectionReasonSchema,
  ProcessSellerOrderInputSchema,
  ChangeShipmentInputSchema,
  DELIVERY_AUTO_CONFIRM_DAYS,
  UuidSchema,
  type CheckoutQuote,
  type CourierChoice,
  type DeliveryDestination,
  type CustomerOrder,
  type DeliveryContact,
  type DeliveryMode,
  type Desk,
  type SellerOrder,
  type SellerOrderSnapshot,
  type ProcessSellerOrderInput,
  type ChangeShipmentInput,
  failureHistoryReason,
  type SellerRejectionReason,
  type SetSellerDeliveryRateInput,
  type SetAllWilayaRatesInput,
  CUSTOMER_CONFIRMATION_HOURS,
  FreeShippingSchema,
  type FreeShipping,
  CarrierChoiceSchema,
  type CarrierChoice,
  type SellerCarriers,
} from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';
import { readCartSnapshot } from './cart-repository.js';
import {
  DeliveryWriteError,
  PostgresDeliveryRepository,
  type RatePlanSource,
  type SellerRatePlan,
  readDeliveryDestinations,
  resolveSellerDeliveryRate,
  homeDifferenceMinor,
  resolveFreeShipping,
  resolveSellerStopDesk,
} from './delivery-repository.js';
import { realInventory, validateCheckoutPolicy, type CheckoutPolicy } from './checkout-policy.js';

export class OrderWriteError extends Error {
  constructor(
    readonly code:
      | 'CHECKOUT_DISABLED'
      | 'PREORDER_ACCEPTANCE_REQUIRED'
      | 'COUPON_INVALID'
      | 'QUOTE_CHANGED'
      | 'QUOTE_EXPIRED'
      | 'ORDER_NOT_FOUND'
      | 'ORDER_STATE_CONFLICT'
      | 'CUSTOMER_CONFIRMATION_REQUIRED'
      | 'DEPOSIT_REQUIRED'
      | 'PREORDER_NOT_ARRIVED'
      | 'ORDER_STOCK_INSUFFICIENT'
      | 'ORDER_OFFER_UNAVAILABLE'
      | 'ORDER_EDIT_CLOSED',
    // Shipping coverage is evaluated before any order or reservation is written.
  ) {
    super(code);
    this.name = 'OrderWriteError';
  }
}
type Actor = { type: 'customer' | 'seller_user' | 'service'; id: string };
async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
/**
 * Client confirmation before acceptance (owner, 2026-12-12), for the seller order `so`: when the
 * client confirmed (their link or order page) or the shop recorded it (phone / WhatsApp).
 */
export const CLIENT_CONFIRMED_AT_SQL = `least(
  (SELECT soc.confirmed_at FROM commerce.seller_order_confirmations soc WHERE soc.seller_order_id=so.id),
  (SELECT oc.answered_at FROM commerce.order_confirmations oc
     WHERE oc.order_id=so.order_id AND oc.answer='CONFIRMED'))`;
const CONFIRMATION_REQUIRED_SQL = `(SELECT ro.confirmation_required FROM commerce.orders ro WHERE ro.id=so.order_id)`;
const DISOWNED_SQL = `EXISTS (SELECT 1 FROM commerce.order_confirmations oc
  WHERE oc.order_id=so.order_id AND oc.answer='DISOWNED')`;
/**
 * The shop's real acceptance deadline: unchanged for orders without the rule; otherwise 48 h to
 * get the client's confirmation, then the usual window from the moment it came.
 */
export const EFFECTIVE_DEADLINE_SQL = `(CASE WHEN ${CONFIRMATION_REQUIRED_SQL} THEN
  CASE WHEN ${CLIENT_CONFIRMED_AT_SQL} IS NULL THEN so.created_at + interval '48 hours'
  ELSE least(so.acceptance_deadline, ${CLIENT_CONFIRMED_AT_SQL}
    + (so.acceptance_deadline - so.created_at - interval '48 hours')) END
  ELSE so.acceptance_deadline END)`;
/** The name of a courier choice for this shop, or null when the shop cannot use it. */
async function carrierLabel(
  db: Pool | PoolClient,
  sellerId: string,
  choice: CarrierChoice,
): Promise<string | null> {
  if (choice.kind === 'SHOP') return 'Livraison par la boutique';
  if (choice.kind === 'OTHER') return choice.name;
  if (choice.kind === 'OWN') {
    const own = await db.query<{ host: string | null }>(
      'SELECT host FROM sellers.courier_accounts WHERE seller_id=$1 AND provider=$2',
      [sellerId, choice.provider],
    );
    const row = own.rows[0];
    if (!row) return null;
    return choice.provider === 'yalidine' ? 'Yalidine' : `EcoTrack (${row.host ?? ''})`;
  }
  const atlas = await db.query<{ name: string }>(
    'SELECT name FROM platform.courier_accounts WHERE id=$1 AND enabled',
    [choice.accountId],
  );
  return atlas.rows[0] ? `Atlas DZ · ${atlas.rows[0].name}` : null;
}
// The courier's last reading is added only once a parcel was read (absent otherwise).
const SELLER_JSON = `(jsonb_build_object('id', so.id, 'orderId', so.order_id, 'status', so.status,
  'version', so.row_version, 'createdAt', to_char(so.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'acceptanceDeadline', to_char(${EFFECTIVE_DEADLINE_SQL} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'snapshot', so.snapshot,
  'dataClass',(SELECT CASE po.payment_state WHEN 'CASH_ON_DELIVERY' THEN 'live' ELSE 'synthetic' END
    FROM commerce.orders po WHERE po.id=so.order_id),
  'paymentState',(SELECT po.payment_state FROM commerce.orders po WHERE po.id=so.order_id),
  -- The address and phone the shop corrected, else those given with the order (000120).
  'deliveryContact',COALESCE(so.delivery_contact,(SELECT cq.snapshot->'deliveryContact'
    FROM commerce.orders co JOIN commerce.checkout_quotes cq ON cq.id=co.quote_id WHERE co.id=so.order_id)),
  'delivery',(SELECT CASE po.payment_state WHEN 'CASH_ON_DELIVERY' THEN 'SELLER_DELIVERY'
    ELSE 'LOCAL_TEST_NO_SHIPMENT' END FROM commerce.orders po WHERE po.id=so.order_id),
  'shipment',so.shipment,'rejectionReason',so.rejection_reason,
  'history',COALESCE((SELECT jsonb_agg(jsonb_build_object('version',h.version,'status',h.status,
    'attribution',CASE h.actor_type WHEN 'seller_user' THEN 'SELLER' WHEN 'customer' THEN 'CUSTOMER' ELSE 'SYSTEM' END,
    'occurredAt',to_char(h.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'reason',h.reason) ORDER BY h.version)
    FROM commerce.seller_order_history h WHERE h.seller_order_id=so.id),'[]'::jsonb))
  || COALESCE((SELECT jsonb_build_object('courierStatus',jsonb_build_object('provider',cp.provider,
    'stage',cp.stage,'status',cp.status,
    'readAt',to_char(cp.status_read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
    FROM commerce.courier_parcels cp WHERE cp.seller_order_id=so.id AND cp.stage IS NOT NULL),
    '{}'::jsonb)
  || COALESCE((SELECT jsonb_build_object('courierPickup',jsonb_build_object('provider',cp.provider,
    'name',cp.stop_desk_name,'address',cp.stop_desk_address))
    FROM commerce.courier_parcels cp WHERE cp.seller_order_id=so.id AND cp.stop_desk_id IS NOT NULL),
    '{}'::jsonb)
  -- Whether the client confirmed the order (only on orders placed under the rule).
  || CASE WHEN ${CONFIRMATION_REQUIRED_SQL} THEN jsonb_build_object('customerConfirmation',
    jsonb_build_object(
      'confirmedAt', to_char(${CLIENT_CONFIRMED_AT_SQL} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'by', CASE
        WHEN EXISTS (SELECT 1 FROM commerce.order_confirmations oc
          WHERE oc.order_id=so.order_id AND oc.answer='CONFIRMED') THEN 'CUSTOMER'
        WHEN EXISTS (SELECT 1 FROM commerce.seller_order_confirmations soc
          WHERE soc.seller_order_id=so.id) THEN 'SELLER' END,
      'disowned', ${DISOWNED_SQL},
      -- The shop's own check: the only thing that opens « Accepter » (owner, 2026-12-18).
      'shopConfirmedAt', (SELECT to_char(soc.confirmed_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        FROM commerce.seller_order_confirmations soc WHERE soc.seller_order_id=so.id),
      'shopChannel', (SELECT soc.channel FROM commerce.seller_order_confirmations soc
        WHERE soc.seller_order_id=so.id))) ELSE '{}'::jsonb END
  -- The courier the shop chose at acceptance (owner, 2026-12-12).
  || COALESCE((SELECT jsonb_build_object('carrier', jsonb_build_object('choice', oc.choice,
      'label', oc.label)) FROM commerce.seller_order_carriers oc WHERE oc.seller_order_id=so.id),
    '{}'::jsonb)
  -- The shop's phones, for the client on their own order (owner, 2026-12-12).
  || COALESCE((SELECT jsonb_build_object('sellerPhones',
      to_jsonb(array_remove(ARRAY[ps.phone_1, ps.phone_2], NULL)))
    FROM sellers.sellers ps WHERE ps.id=so.seller_id AND ps.phone_1 IS NOT NULL),'{}'::jsonb)
  -- The items' product pages, for the links in the shop's WhatsApp message (owner, 2026-12-19).
  || COALESCE((SELECT jsonb_build_object('productLinks',
      jsonb_agg(jsonb_build_object('productId',lp.id,'slug',lp.slug) ORDER BY lp.id))
    FROM catalog.products lp WHERE lp.id IN (SELECT (li->>'productId')::uuid
      FROM jsonb_array_elements(so.snapshot->'items') li) HAVING count(*) > 0),'{}'::jsonb)
  -- The shop's own WhatsApp, for the customer to write to (owner, 2026-12-11).
  || COALESCE((SELECT jsonb_build_object('sellerWhatsapp',ws.whatsapp_phone) FROM sellers.sellers ws
    WHERE ws.id=so.seller_id AND ws.whatsapp_phone IS NOT NULL),'{}'::jsonb)
  -- An accepted pre-order: deposit and import stage (owner, 2026-12-20).
  || COALESCE((SELECT jsonb_build_object('preorderImport',jsonb_build_object(
      'depositMinor',pi.deposit_minor,'stage',pi.stage,
      'acceptedAt',to_char(pi.accepted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'boughtAt',to_char(pi.bought_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'arrivedAt',to_char(pi.arrived_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
    FROM commerce.preorder_imports pi WHERE pi.seller_order_id=so.id),'{}'::jsonb)
  -- An order the shop created, and its edits with what changed (owner, 2026-12-22).
  || CASE WHEN so.source <> 'ONLINE' THEN jsonb_build_object('source',so.source) ELSE '{}'::jsonb END
  || COALESCE((SELECT jsonb_build_object('edits',jsonb_agg(jsonb_build_object('revision',e.revision,
      'editedAt',to_char(e.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'reason',e.reason,'previousTotalMinor',e.previous_snapshot->'totalMinor',
      'totalMinor',e.next_total,'previousItems',e.previous_snapshot->'items') ORDER BY e.revision))
    FROM (SELECT r.*,COALESCE(lead(r.previous_snapshot->'totalMinor') OVER (ORDER BY r.revision),
        so.snapshot->'totalMinor') AS next_total
      FROM commerce.seller_order_revisions r WHERE r.seller_order_id=so.id) e
    HAVING count(*) > 0),'{}'::jsonb)
  -- The courier office the shop chose for a pickup order (owner, 2026-12-19).
  || COALESCE((SELECT jsonb_build_object('pickupOffice',jsonb_build_object('name',oo.name,
      'address',oo.address,'mapsUrl',oo.maps_url))
    FROM commerce.seller_order_offices oo WHERE oo.seller_order_id=so.id),'{}'::jsonb))`;
async function readOrder(
  db: Pool | PoolClient,
  customerId: string,
  orderId: string,
): Promise<CustomerOrder | null> {
  const result = await db.query<{ order: unknown }>(
    `SELECT jsonb_build_object('id',o.id,'quote',q.snapshot,
    'paymentState',o.payment_state,'sellerOrders',(SELECT jsonb_agg(${SELLER_JSON} ORDER BY so.seller_id)
      FROM commerce.seller_orders so WHERE so.order_id=o.id)) AS "order"
    FROM commerce.orders o JOIN commerce.checkout_quotes q ON q.id=o.quote_id
    WHERE o.customer_id=$1 AND o.id=$2`,
    [customerId, orderId],
  );
  return result.rows[0] ? CustomerOrderSchema.parse(result.rows[0].order) : null;
}
async function readSellerOrder(
  db: Pool | PoolClient,
  sellerId: string,
  id: string,
): Promise<SellerOrder | null> {
  const result = await db.query<{ order: unknown }>(
    `SELECT ${SELLER_JSON} AS "order" FROM commerce.seller_orders so WHERE so.id=$1 AND so.seller_id=$2`,
    [id, sellerId],
  );
  return result.rows[0] ? SellerOrderSchema.parse(result.rows[0].order) : null;
}
async function clock(client: PoolClient): Promise<Date> {
  const result = await client.query<{ now: Date }>(
    "SELECT date_trunc('milliseconds',clock_timestamp()) AS now",
  );
  const now = result.rows[0]?.now;
  if (!now) throw new Error('Database clock unavailable');
  return now;
}
// All checkout mutations lock cart -> ordered sellers -> ordered offers; offer administration
// also acquires seller before offer. No stock is reserved by quote creation.
/** One shop's parcel with one of Atlas DZ's couriers, as the API prices it now. */
export interface CourierPriceRequest {
  readonly sellerId: string;
  readonly destinationId: string;
  readonly accountId: string;
  readonly mode: 'HOME' | 'DESK';
  readonly deskId: string | null;
}
export interface CourierPrice {
  readonly name: string;
  /** What the customer pays: courierMinor + feeMinor. */
  readonly priceMinor: number;
  readonly courierMinor: number;
  readonly feeMinor: number;
  readonly desk: {
    readonly id: string;
    readonly name: string;
    readonly address: string | null;
  } | null;
}
/** Prices a courier choice (null: not offered for this parcel any more). */
export type CourierPricer = (request: CourierPriceRequest) => Promise<CourierPrice | null>;
/** How each shop's parcel travels: shop rates (one mode, or per shop) or a chosen courier. */
interface DeliveryPlan {
  readonly mode: DeliveryMode;
  readonly sellerModes?: ReadonlyMap<string, DeliveryMode>;
  readonly couriers: readonly CourierChoice[];
  readonly pricer: CourierPricer | null;
  /** Offices the customer picked, already checked against the shop's courier by the API. */
  readonly desks?: readonly ChosenDesk[];
}
/** One shop's office picked by the customer (livraison simple, 2026-12-22). */
export interface ChosenDesk {
  readonly sellerId: string;
  readonly desk: Desk;
}

async function lockedTerms(
  client: PoolClient,
  customerId: string,
  version: number,
  destinationId: string,
  live: boolean,
  couponCodes: readonly string[] = [],
  plan: DeliveryPlan = { mode: 'HOME', couriers: [], pricer: null },
  /** « Acheter » (owner, 2026-12-17): only these cart offers; empty = the whole cart. */
  only: readonly string[] = [],
): Promise<SellerOrderSnapshot[]> {
  const cart = await client.query<{ row_version: number }>(
    'SELECT row_version FROM commerce.carts WHERE customer_id=$1 FOR UPDATE',
    [customerId],
  );
  if (cart.rows[0]?.row_version !== version) throw new OrderWriteError('QUOTE_CHANGED');
  const ids = await client.query<{ id: string }>(
    'SELECT offer_id AS id FROM commerce.cart_items WHERE customer_id=$1 ORDER BY offer_id',
    [customerId],
  );
  const inCart = ids.rows.map((row) => row.id);
  if (only.some((offerId) => !inCart.includes(offerId))) throw new OrderWriteError('QUOTE_CHANGED');
  const offerIds = only.length ? inCart.filter((offerId) => only.includes(offerId)) : inCart;
  if (offerIds.length === 0 || offerIds.length > 50) throw new OrderWriteError('QUOTE_CHANGED');
  await client.query(
    `SELECT id FROM sellers.sellers WHERE id IN (SELECT seller_id FROM offers.offers WHERE id=ANY($1::uuid[])) ORDER BY id FOR UPDATE`,
    [offerIds],
  );
  const locked = await client.query<{
    id: string;
    row_version: number;
    synthetic: boolean;
    any_synthetic: boolean;
  }>(
    `SELECT o.id,o.row_version,(s.is_synthetic AND p.is_synthetic AND c.is_synthetic) AS synthetic,
      (s.is_synthetic OR p.is_synthetic OR c.is_synthetic) AS any_synthetic
    FROM offers.offers o JOIN sellers.sellers s ON s.id=o.seller_id
    JOIN catalog.products p ON p.id=o.product_id JOIN catalog.categories c ON c.id=p.category_id
    WHERE o.id=ANY($1::uuid[]) ORDER BY o.id FOR UPDATE OF o FOR SHARE OF p,c`,
    [offerIds],
  );
  // Synthetic fixtures and live inventory can never be mixed in one order.
  if (
    locked.rows.length !== offerIds.length ||
    locked.rows.some((row) => (live ? row.any_synthetic : !row.synthetic))
  )
    throw new OrderWriteError('CHECKOUT_DISABLED');
  const snapshot = await readCartSnapshot(client, customerId);
  const groups = new Map<string, SellerOrderSnapshot>();
  for (const line of snapshot.items) {
    if (only.length && !(line.offer && only.includes(line.offer.id))) continue;
    if (line.state !== 'AVAILABLE' || !line.offer || !line.product)
      throw new OrderWriteError('QUOTE_CHANGED');
    const offer = line.offer;
    const product = line.product;
    const rowVersion = locked.rows.find((row) => row.id === offer.id)?.row_version;
    if (!rowVersion) throw new OrderWriteError('QUOTE_CHANGED');
    let group = groups.get(offer.seller.id);
    if (!group) {
      group = {
        sellerId: offer.seller.id,
        sellerName: offer.seller.name,
        items: [],
        itemsSubtotalMinor: 0,
        shippingFeeMinor: 0,
        totalMinor: 0,
      };
      groups.set(group.sellerId, group);
    }
    group.items.push({
      offerId: offer.id,
      productId: product.id,
      title: product.title,
      imageUrl: product.imageUrl,
      quantity: line.quantity,
      // A pack's price per pack (owner, 2026-12-21), else the piece price.
      unitPriceMinor: line.itemPriceMinor ?? offer.priceMinor,
      offerVersion: rowVersion,
      handlingDays: offer.handlingDays,
      preorder: offer.preorder ?? null,
      // Last, as in the snapshot schema: quotes are compared as JSON.
      variantLabel: offer.variantLabel ?? null,
      ...(line.packSize > 1 ? { packSize: line.packSize } : {}),
    });
    group.itemsSubtotalMinor += (line.itemPriceMinor ?? offer.priceMinor) * line.quantity;
  }
  const couriers = new Map<string, NonNullable<SellerOrderSnapshot['courier']>>();
  let destination: DeliveryDestination | undefined;
  // One office per shop of this cart, never twice.
  const desks = plan.desks ?? [];
  if (
    new Set(desks.map((d) => d.sellerId)).size !== desks.length ||
    desks.some((d) => !groups.has(d.sellerId))
  )
    throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
  for (const group of groups.values()) {
    const choice = plan.couriers.find((c) => c.sellerId === group.sellerId);
    const chosenDesk = desks.find((d) => d.sellerId === group.sellerId)?.desk;
    if (choice && chosenDesk) throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
    if (choice) {
      // Priced by the API now (Atlas DZ's courier price + fee), never by the browser.
      const priced = plan.pricer
        ? await plan.pricer({
            sellerId: group.sellerId,
            destinationId,
            accountId: choice.accountId,
            mode: choice.mode,
            deskId: choice.deskId ?? null,
          })
        : null;
      destination ??= (await readDeliveryDestinations(client)).find((d) => d.id === destinationId);
      if (!priced || !destination || (choice.mode === 'DESK') !== (priced.desk !== null))
        throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
      group.shippingFeeMinor = priced.priceMinor;
      group.totalMinor = group.itemsSubtotalMinor + priced.priceMinor;
      // The courier stands in for the shop's rate: it delivers and collects the cash.
      group.deliveryRate = {
        id: choice.accountId,
        version: 1,
        destination,
        codCollector: 'SELLER_COURIER',
        deliveryDays: null,
        ...(choice.mode === 'DESK' ? { mode: 'STOP_DESK' as const } : {}),
      };
      couriers.set(group.sellerId, {
        accountId: choice.accountId,
        name: priced.name,
        mode: choice.mode,
        desk: priced.desk,
        courierMinor: priced.courierMinor,
        feeMinor: priced.feeMinor,
      });
      continue;
    }
    const mode = plan.sellerModes?.get(group.sellerId) ?? plan.mode;
    // An office goes with collection at the office only.
    if (chosenDesk && mode !== 'STOP_DESK') throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
    // Stop desk only if every seller of the cart offers it in the buyer's wilaya.
    const rate =
      mode === 'STOP_DESK'
        ? await resolveSellerStopDesk(client, group.sellerId, destinationId)
        : await resolveSellerDeliveryRate(client, group.sellerId, destinationId);
    if (!rate?.enabled) throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
    // The shop's free shipping « dès X DA » (owner, 2026-12-12): its fee is 0 once reached.
    const free = await resolveFreeShipping(client, group.sellerId, rate.destination);
    const reached = free !== undefined && group.itemsSubtotalMinor >= free.minSubtotalMinor;
    let fee = rate.shippingFeeMinor;
    if (reached && (free.modes === 'BOTH' || (free.modes === 'DESK') === (mode === 'STOP_DESK')))
      fee = 0;
    else if (reached && free.modes === 'DESK')
      // Free at the office, but the client prefers home: only the difference (2026-12-24).
      fee = homeDifferenceMinor(
        fee,
        (await resolveSellerStopDesk(client, group.sellerId, destinationId))?.stopDeskFeeMinor,
      );
    const freeShipping = reached && fee === 0;
    group.shippingFeeMinor = fee;
    group.totalMinor = group.itemsSubtotalMinor + fee;
    group.deliveryRate = {
      id: rate.id,
      version: rate.version,
      destination: rate.destination,
      codCollector: rate.codCollector,
      deliveryDays: rate.deliveryDays ?? null,
      // Last, as in the snapshot schema (quotes compare as JSON); absent for home delivery.
      ...(mode === 'STOP_DESK' ? { mode: 'STOP_DESK' as const } : {}),
      ...(chosenDesk ? { desk: { ...chosenDesk, provider: 'yalidine' as const } } : {}),
    };
    if (freeShipping) group.freeShipping = true;
  }
  // The seller's legal identity at quote time, printed on the order summary (law 18-05).
  const legal = await client.query<{ id: string; legal: SellerOrderSnapshot['sellerLegal'] }>(
    `SELECT id, CASE WHEN legal_name IS NOT NULL AND register_kind IS NOT NULL
        AND register_number IS NOT NULL AND tax_id IS NOT NULL AND legal_address IS NOT NULL
        AND contact_phone IS NOT NULL AND contact_email IS NOT NULL
        THEN jsonb_build_object('legalName', legal_name, 'registerKind', register_kind,
          'registerNumber', register_number, 'taxId', tax_id, 'address', legal_address,
          'phone', contact_phone, 'email', contact_email) END AS legal
     FROM sellers.sellers WHERE id = ANY($1::uuid[])`,
    [[...groups.keys()]],
  );
  // Parsed so key order matches the stored quote (jsonb reorders keys; quotes compare as JSON).
  for (const group of groups.values()) {
    const found = legal.rows.find((row) => row.id === group.sellerId)?.legal ?? null;
    group.sellerLegal = found === null ? null : SellerLegalSchema.parse(found);
  }
  // Seller discounts: a typed code, or the shop's automatic discount (owner, 2026-12-11), takes a
  // percentage or (codes only, 2026-12-18) a fixed amount off the items of that shop, never more
  // than they cost; the eligible one taking the most off applies. Every typed code must
  // be valid for some shop in the cart.
  const codes = [...new Set(couponCodes.map((code) => code.trim().toUpperCase()))];
  for (const group of groups.values()) group.discount = null;
  const coupons = await client.query<{
    seller_id: string;
    code: string;
    percent_off: number | null;
    amount_off_minor: string | null;
    min_subtotal_minor: string;
    automatic: boolean;
  }>(
    `SELECT seller_id, code, percent_off, amount_off_minor, min_subtotal_minor, automatic
     FROM sellers.coupons
     WHERE seller_id = ANY($1::uuid[]) AND (code = ANY($2::text[]) OR automatic) AND active
       AND (ends_at IS NULL OR ends_at > clock_timestamp())
       AND (max_uses IS NULL OR used_count < max_uses)
     ORDER BY seller_id, automatic DESC, code FOR UPDATE`,
    [[...groups.keys()], codes],
  );
  const valid = new Set<string>();
  for (const group of groups.values()) {
    const eligible = coupons.rows.filter(
      (row) =>
        row.seller_id === group.sellerId &&
        Number(row.min_subtotal_minor) <= group.itemsSubtotalMinor,
    );
    for (const row of eligible) if (!row.automatic || codes.includes(row.code)) valid.add(row.code);
    const off = (row: (typeof eligible)[number]) =>
      row.percent_off === null
        ? Math.min(Number(row.amount_off_minor ?? 0), group.itemsSubtotalMinor)
        : Math.floor((group.itemsSubtotalMinor * row.percent_off) / 100);
    // The most off wins; on a tie the automatic one, then the code's name (stable).
    const coupon = eligible.reduce<(typeof eligible)[number] | undefined>(
      (best, row) => (best === undefined || off(row) > off(best) ? row : best),
      undefined,
    );
    if (!coupon) continue;
    const amountMinor = off(coupon);
    group.discount = {
      code: coupon.code,
      percentOff: coupon.percent_off,
      amountMinor,
      ...(coupon.automatic ? { automatic: true as const } : {}),
    };
    group.totalMinor -= amountMinor;
  }
  if (codes.some((code) => !valid.has(code))) throw new OrderWriteError('COUPON_INVALID');
  return [...groups.values()]
    .sort((a, b) => a.sellerId.localeCompare(b.sellerId))
    .map((group) => {
      const courier = couriers.get(group.sellerId);
      const { freeShipping, ...rest } = group;
      // Last, in the snapshot schema's order (quotes compare as JSON): set before the legal
      // identity and discount, free shipping made every such order « changed » (2026-12-18).
      return {
        ...rest,
        items: rest.items.sort((a, b) => a.offerId.localeCompare(b.offerId)),
        ...(courier ? { courier } : {}),
        ...(freeShipping ? { freeShipping } : {}),
      };
    });
}
async function evidence(
  client: PoolClient,
  order: SellerOrder,
  actor: Actor,
  correlationId: string,
  reason: string,
) {
  const occurredAt = (await clock(client)).toISOString();
  const event = EventEnvelopeSchema.parse({
    eventId: randomUUID(),
    eventType:
      reason === 'PLACED'
        ? 'seller_order.routed'
        : reason === 'SHOP_CREATED'
          ? 'seller_order.shop_created'
          : reason === 'EDITED'
            ? 'seller_order.edited'
            : reason === 'TRACKING_CHANGED'
              ? 'seller_order.tracking_changed'
              : ['REJECTED', 'CANCELLED', 'EXPIRED', 'DELIVERED', 'DELIVERY_FAILED'].includes(
                    order.status,
                  )
                ? 'seller_order.closed'
                : 'seller_order.progressed',
    eventVersion: 1,
    occurredAt,
    producer: 'atlas-api',
    aggregateType: 'seller_order',
    aggregateId: order.id,
    aggregateVersion: order.version,
    correlationId,
    causationId: null,
    actor,
    data: {
      orderId: order.orderId,
      sellerOrderId: order.id,
      sellerId: order.snapshot.sellerId,
      status: order.status,
      dataClass: order.dataClass,
    },
  });
  await client.query(
    'INSERT INTO commerce.seller_order_history(seller_order_id,version,status,actor_type,actor_id,occurred_at,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [order.id, order.version, order.status, actor.type, actor.id, occurredAt, reason],
  );
  await client.query(
    `INSERT INTO platform.audit_events(occurred_at,actor_type,actor_id,scope_snapshot,action,outcome,entity_type,entity_id,entity_version,correlation_id,after_data)
    VALUES($1,$2,$3,$4,$5,'SUCCEEDED','seller_order',$6,$7,$8,$9)`,
    [
      occurredAt,
      actor.type,
      actor.id,
      JSON.stringify(
        actor.type === 'seller_user'
          ? { type: 'SELLER', id: order.snapshot.sellerId }
          : { type: 'GLOBAL' },
      ),
      event.eventType,
      order.id,
      order.version,
      correlationId,
      JSON.stringify({ ...event.data, reason }),
    ],
  );
  await client.query(
    `INSERT INTO platform.outbox_events(event_id,event_type,event_version,producer,aggregate_type,aggregate_id,aggregate_version,payload,actor_type,actor_id,correlation_id,occurred_at)
    VALUES($1,$2,1,'atlas-api','seller_order',$3,$4,$5,$6,$7,$8,$9)`,
    [
      event.eventId,
      event.eventType,
      order.id,
      order.version,
      JSON.stringify(event.data),
      actor.type,
      actor.id,
      correlationId,
      occurredAt,
    ],
  );
}
type ShopItems = SellerOrderSnapshot['items'];
/**
 * The shop's own order lines (owner, 2026-12-22): its offers, locked, at the price it chose. An
 * offer already on the order stays usable even if it went offline since.
 */
async function shopItems(
  client: PoolClient,
  sellerId: string,
  lines: CreateShopOrderInput['items'],
  live: boolean,
  keep: ReadonlySet<string> = new Set(),
): Promise<ShopItems> {
  const rows = await client.query<{
    id: string;
    row_version: number;
    status: string;
    handling_days: number;
    packs: { size: number }[];
    synthetic: boolean;
    any_synthetic: boolean;
    product_id: string;
    title: ShopItems[number]['title'];
    image_url: ShopItems[number]['imageUrl'];
    preorder: ShopItems[number]['preorder'];
    variant_label: string | null;
  }>(
    `SELECT o.id,o.row_version,o.status,o.handling_days,o.packs,
       (s.is_synthetic AND p.is_synthetic AND c.is_synthetic) AS synthetic,
       (s.is_synthetic OR p.is_synthetic OR c.is_synthetic) AS any_synthetic,
       p.id AS product_id,
       jsonb_strip_nulls(jsonb_build_object('fr',p.title_fr,'ar',p.title_ar,'en',p.title_en)) AS title,
       p.image_url,
       CASE WHEN o.preorder THEN jsonb_build_object('minDays',o.preorder_min_days,
         'maxDays',o.preorder_max_days,'origin',o.preorder_origin)
         || CASE WHEN o.preorder_deposit_percent IS NULL THEN '{}'::jsonb
            ELSE jsonb_build_object('depositPercent',o.preorder_deposit_percent) END END AS preorder,
       (SELECT v.label FROM catalog.product_variants v WHERE v.id=o.variant_id) AS variant_label
     FROM offers.offers o JOIN sellers.sellers s ON s.id=o.seller_id
     JOIN catalog.products p ON p.id=o.product_id JOIN catalog.categories c ON c.id=p.category_id
     WHERE o.id=ANY($1::uuid[]) AND o.seller_id=$2 ORDER BY o.id FOR UPDATE OF o`,
    [lines.map((line) => line.offerId), sellerId],
  );
  return lines
    .map((line) => {
      const row = rows.rows.find((found) => found.id === line.offerId);
      if (!row || (row.status !== 'APPROVED' && !keep.has(row.id)))
        throw new OrderWriteError('ORDER_OFFER_UNAVAILABLE');
      if (live ? row.any_synthetic : !row.synthetic) throw new OrderWriteError('CHECKOUT_DISABLED');
      if (line.packSize && !row.packs.some((pack) => pack.size === line.packSize))
        throw new OrderWriteError('ORDER_OFFER_UNAVAILABLE');
      return {
        offerId: row.id,
        productId: row.product_id,
        title: row.title,
        imageUrl: row.image_url,
        quantity: line.quantity,
        unitPriceMinor: line.unitPriceMinor,
        offerVersion: row.row_version,
        handlingDays: row.handling_days,
        preorder: row.preorder ?? null,
        variantLabel: row.variant_label,
        ...(line.packSize ? { packSize: line.packSize } : {}),
      };
    })
    .sort((a, b) => a.offerId.localeCompare(b.offerId));
}
/** Takes each item's pieces from stock, recorded under this revision of the order. */
async function reserveItems(
  client: PoolClient,
  sellerOrderId: string,
  sellerId: string,
  items: ShopItems,
  revision: number,
) {
  for (const item of items) {
    const pieces = item.quantity * (item.packSize ?? 1);
    const reserved = await client.query(
      `UPDATE offers.offers SET available_quantity=available_quantity-$2,row_version=row_version+1
       WHERE id=$1 AND available_quantity >= $2`,
      [item.offerId, pieces],
    );
    if (reserved.rowCount !== 1) throw new OrderWriteError('ORDER_STOCK_INSUFFICIENT');
    await client.query(
      `INSERT INTO commerce.stock_reservations(seller_order_id,offer_id,seller_id,quantity,revision)
       VALUES($1,$2,$3,$4,$5)`,
      [sellerOrderId, item.offerId, sellerId, pieces, revision],
    );
  }
}
type ShopDiscount = { percentOff: number | null; amountMinor: number };
const discountInput = (input: ShopDiscountInput): ShopDiscount =>
  input.kind === 'PERCENT'
    ? { percentOff: input.percentOff, amountMinor: 0 }
    : { percentOff: null, amountMinor: input.amountMinor };
/** The shop's discount on these items: a percentage or an amount, never more than they cost. */
function shopDiscountOn(discount: ShopDiscount | undefined, itemsMinor: number) {
  if (!discount) return undefined;
  const amountMinor =
    discount.percentOff === null
      ? Math.min(discount.amountMinor, itemsMinor)
      : Math.floor((itemsMinor * discount.percentOff) / 100);
  return amountMinor >= 1 ? { percentOff: discount.percentOff, amountMinor } : undefined;
}

export class PostgresOrderRepository {
  private readonly policy: CheckoutPolicy | null;
  private readonly delivery: PostgresDeliveryRepository;
  private readonly courierPricer: CourierPricer | null;
  constructor(
    private readonly pool: Pool,
    policy: CheckoutPolicy | null = null,
    /**
     * Delivery settings with checkout off (the online test copy): sellers set rates and shoppers
     * see fees, while quotes and orders stay refused (no policy).
     */
    options: {
      readonly deliveryWithoutCheckout?: boolean;
      /** Prices Atlas DZ's courier choices (the API's platform couriers); none: refused. */
      readonly courierPricer?: CourierPricer;
    } = {},
  ) {
    this.courierPricer = options.courierPricer ?? null;
    if (policy) {
      validateCheckoutPolicy(policy);
      if (policy.environment === 'local' || policy.environment === 'test')
        UuidSchema.parse(policy.customerId);
    }
    this.policy = policy ? Object.freeze({ ...policy }) : null;
    this.delivery = new PostgresDeliveryRepository(
      pool,
      // A pilot uses the test copy's delivery settings (any approved or pending shop).
      policy?.environment === 'pilot'
        ? 'preview'
        : (policy?.environment ?? (options.deliveryWithoutCheckout === true ? 'preview' : null)),
    );
  }
  /** Whether an existing order (by owner and payment state) belongs to this checkout mode. */
  private owns(customerId: string, paymentState: string): boolean {
    if (!this.policy) return false;
    if (this.policy.environment === 'live') return paymentState === 'CASH_ON_DELIVERY';
    if (this.policy.environment === 'pilot') return paymentState === 'NOT_APPLICABLE_TEST';
    return paymentState === 'NOT_APPLICABLE_TEST' && customerId === this.policy.customerId;
  }
  sellerFees(destinationId: string, sellerIds: readonly string[]) {
    return this.delivery.sellerFees(destinationId, sellerIds);
  }
  listDestinations() {
    return this.delivery.listDestinations();
  }
  listSellerRates(sellerId: string) {
    return this.delivery.listSellerRates(sellerId);
  }
  deliveryCoverage(sellerIds?: readonly string[]) {
    return this.delivery.coverage(sellerIds);
  }
  setSellerRate(
    sellerId: string,
    actorId: string,
    destinationId: string,
    input: SetSellerDeliveryRateInput,
    correlationId: string,
    actorType: 'seller_user' | 'staff' = 'seller_user',
  ) {
    return this.delivery.setSellerRate(
      sellerId,
      actorId,
      destinationId,
      input,
      correlationId,
      actorType,
    );
  }
  setAllWilayaRates(
    sellerId: string,
    actorId: string,
    input: SetAllWilayaRatesInput,
    correlationId: string,
  ) {
    return this.delivery.setAllWilayaRates(sellerId, actorId, input, correlationId);
  }
  applySellerRatePlan(
    sellerId: string,
    actorId: string,
    plan: SellerRatePlan,
    source: RatePlanSource,
    correlationId: string,
  ) {
    return this.delivery.applySellerRatePlan(sellerId, actorId, plan, source, correlationId);
  }
  private enabled(customerId: string): CheckoutPolicy {
    UuidSchema.parse(customerId);
    if (
      !this.policy ||
      ((this.policy.environment === 'local' || this.policy.environment === 'test') &&
        this.policy.customerId !== customerId)
    )
      throw new OrderWriteError('CHECKOUT_DISABLED');
    return this.policy;
  }
  async createQuote(
    customerId: string,
    expectedVersion: number,
    destinationId: string,
    deliveryContact: DeliveryContact,
    acceptPreorder = false,
    couponCodes: readonly string[] = [],
    deliveryMode: DeliveryMode = 'HOME',
    courierChoices: readonly CourierChoice[] = [],
    onlyOfferIds: readonly string[] = [],
    desks: readonly ChosenDesk[] = [],
  ): Promise<CheckoutQuote> {
    const policy = this.enabled(customerId);
    for (const offerId of onlyOfferIds) UuidSchema.parse(offerId);
    UuidSchema.parse(destinationId);
    const contact = DeliveryContactSchema.parse(deliveryContact);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1)
      throw new OrderWriteError('QUOTE_CHANGED');
    return transaction(this.pool, async (client) => {
      const sellers = await lockedTerms(
        client,
        customerId,
        expectedVersion,
        destinationId,
        realInventory(policy),
        couponCodes,
        {
          mode: DeliveryModeSchema.parse(deliveryMode),
          couriers: courierChoices,
          pricer: this.courierPricer,
          desks,
        },
        onlyOfferIds,
      );
      // Pre-order items need the buyer's explicit acceptance of the estimated delay.
      const preorder = sellers.some((seller) => seller.items.some((item) => item.preorder));
      if (preorder && !acceptPreorder) throw new OrderWriteError('PREORDER_ACCEPTANCE_REQUIRED');
      const now = await clock(client);
      const quote = CheckoutQuoteSchema.parse({
        id: randomUUID(),
        ...(preorder ? { preorderAccepted: true } : {}),
        cartVersion: expectedVersion,
        ...(onlyOfferIds.length ? { onlyOfferIds: [...onlyOfferIds] } : {}),
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + policy.quoteLifetimeSeconds * 1000).toISOString(),
        currency: 'DZD',
        totalMinor: sellers.reduce((sum, seller) => sum + seller.totalMinor, 0),
        dataClass: policy.environment === 'live' ? 'live' : 'synthetic',
        paymentArrangement:
          policy.environment === 'live' ? 'CASH_ON_DELIVERY' : 'TEST_ONLY_NO_PAYMENT',
        delivery: policy.environment === 'live' ? 'SELLER_DELIVERY' : 'LOCAL_TEST_NO_SHIPMENT',
        destination: sellers[0]?.deliveryRate?.destination,
        deliveryContact: contact,
        policy: {
          revision:
            policy.environment === 'live' ? 'live-destination-cod-v1' : 'local-destination-cod-v2',
          shippingRule: 'ONE_SELLER_CHARGE_PER_ORDER_DESTINATION',
          codModel: 'SELLER_OR_COURIER_COLLECTS',
          acceptanceWindowSeconds: policy.acceptanceWindowSeconds,
        },
        sellers,
        ...(couponCodes.length > 0
          ? { couponCodes: [...new Set(couponCodes.map((code) => code.trim().toUpperCase()))] }
          : {}),
      });
      await client.query(
        'INSERT INTO commerce.checkout_quotes(id,customer_id,cart_version,snapshot,created_at,expires_at) VALUES($1,$2,$3,$4,$5,$6)',
        [
          quote.id,
          customerId,
          quote.cartVersion,
          JSON.stringify(quote),
          quote.createdAt,
          quote.expiresAt,
        ],
      );
      return quote;
    });
  }
  async getQuote(customerId: string, id: string): Promise<CheckoutQuote | null> {
    UuidSchema.parse(customerId);
    UuidSchema.parse(id);
    const result = await this.pool.query<{ snapshot: unknown }>(
      'SELECT snapshot FROM commerce.checkout_quotes WHERE id=$1 AND customer_id=$2',
      [id, customerId],
    );
    return result.rows[0] ? CheckoutQuoteSchema.parse(result.rows[0].snapshot) : null;
  }
  async place(customerId: string, quoteId: string, correlationId: string): Promise<CustomerOrder> {
    const policy = this.enabled(customerId);
    const live = policy.environment === 'live';
    UuidSchema.parse(quoteId);
    CorrelationIdSchema.parse(correlationId);
    return transaction(this.pool, async (client) => {
      const result = await client.query<{ snapshot: unknown }>(
        'SELECT snapshot FROM commerce.checkout_quotes WHERE id=$1 AND customer_id=$2 FOR UPDATE',
        [quoteId, customerId],
      );
      if (!result.rows[0]) throw new OrderWriteError('ORDER_NOT_FOUND');
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM commerce.orders WHERE quote_id=$1 AND customer_id=$2',
        [quoteId, customerId],
      );
      if (existing.rows[0]) {
        const order = await readOrder(client, customerId, existing.rows[0].id);
        if (order) return order;
        throw new Error('Order snapshot missing');
      }
      const quote = CheckoutQuoteSchema.parse(result.rows[0].snapshot);
      if ((quote.dataClass === 'live') !== live) throw new OrderWriteError('QUOTE_CHANGED');
      // Old unplaced fixture quotes must be replaced; already-placed retries returned above.
      if (!quote.destination || !quote.deliveryContact) throw new OrderWriteError('QUOTE_CHANGED');
      const terms = await lockedTerms(
        client,
        customerId,
        quote.cartVersion,
        quote.destination.id,
        realInventory(policy),
        quote.couponCodes ?? [],
        // Each shop's quoted delivery, priced again: a fee change makes the quote stale.
        {
          mode: 'HOME',
          sellerModes: new Map(
            quote.sellers.map((seller) => [seller.sellerId, seller.deliveryRate?.mode ?? 'HOME']),
          ),
          couriers: quote.sellers.flatMap((seller) =>
            seller.courier
              ? [
                  {
                    sellerId: seller.sellerId,
                    accountId: seller.courier.accountId,
                    mode: seller.courier.mode,
                    ...(seller.courier.desk ? { deskId: seller.courier.desk.id } : {}),
                  },
                ]
              : [],
          ),
          pricer: this.courierPricer,
          // The offices picked at quote time (checked then), kept as quoted.
          desks: quote.sellers.flatMap((seller) => {
            const desk = seller.deliveryRate?.desk;
            if (!desk) return [];
            const { id, name, address, communeName } = desk;
            return [{ sellerId: seller.sellerId, desk: { id, name, address, communeName } }];
          }),
        },
        quote.onlyOfferIds ?? [],
      );
      const now = await clock(client);
      if (new Date(quote.expiresAt).getTime() <= now.getTime())
        throw new OrderWriteError('QUOTE_EXPIRED');
      if (JSON.stringify(terms) !== JSON.stringify(quote.sellers))
        throw new OrderWriteError('QUOTE_CHANGED');
      // Count each discount use now; the coupon rows are locked by lockedTerms above.
      for (const seller of quote.sellers) {
        if (!seller.discount) continue;
        const counted = await client.query(
          `UPDATE sellers.coupons SET used_count = used_count + 1
           WHERE seller_id = $1 AND code = $2 AND (max_uses IS NULL OR used_count < max_uses)`,
          [seller.sellerId, seller.discount.code],
        );
        if (counted.rowCount !== 1) throw new OrderWriteError('COUPON_INVALID');
      }
      const id = randomUUID();
      // Real orders waited for the client's confirmation before the shop accepts (2026-12-12);
      // off since 2026-12-20 unless the policy switches it on: ordering is the confirmation.
      const confirm = policy.environment === 'live' && policy.clientConfirmation === true;
      await client.query(
        'INSERT INTO commerce.orders(id,customer_id,quote_id,payment_state,confirmation_required) VALUES($1,$2,$3,$4,$5)',
        [id, customerId, quoteId, live ? 'CASH_ON_DELIVERY' : 'NOT_APPLICABLE_TEST', confirm],
      );
      for (const seller of quote.sellers) {
        const sellerOrder = SellerOrderSchema.parse({
          id: randomUUID(),
          orderId: id,
          status: 'AWAITING_SELLER',
          version: 1,
          createdAt: now.toISOString(),
          // With the client's confirmation: up to 48 h for it, then the shop's usual window.
          acceptanceDeadline: new Date(
            now.getTime() +
              quote.policy.acceptanceWindowSeconds * 1000 +
              (confirm ? CUSTOMER_CONFIRMATION_HOURS * 3_600_000 : 0),
          ).toISOString(),
          snapshot: seller,
          deliveryContact: quote.deliveryContact,
          dataClass: live ? 'live' : 'synthetic',
          paymentState: live ? 'CASH_ON_DELIVERY' : 'NOT_APPLICABLE_TEST',
          delivery: live ? 'SELLER_DELIVERY' : 'LOCAL_TEST_NO_SHIPMENT',
          shipment: null,
          rejectionReason: null,
          history: [],
        });
        await client.query(
          `INSERT INTO commerce.seller_orders(id,order_id,seller_id,snapshot,created_at,acceptance_deadline) VALUES($1,$2,$3,$4,$5,$6)`,
          [
            sellerOrder.id,
            id,
            seller.sellerId,
            JSON.stringify(seller),
            sellerOrder.createdAt,
            sellerOrder.acceptanceDeadline,
          ],
        );
        for (const item of seller.items) {
          const reserved = await client.query(
            `UPDATE offers.offers SET available_quantity=available_quantity-$2,row_version=row_version+1 WHERE id=$1 AND available_quantity >= $2`,
            [item.offerId, item.quantity * (item.packSize ?? 1)],
          );
          if (reserved.rowCount !== 1) throw new OrderWriteError('QUOTE_CHANGED');
          // Stock counts pieces: a pack of 3 reserves 3 (owner, 2026-12-21).
          await client.query(
            'INSERT INTO commerce.stock_reservations(seller_order_id,offer_id,seller_id,quantity) VALUES($1,$2,$3,$4)',
            [sellerOrder.id, item.offerId, seller.sellerId, item.quantity * (item.packSize ?? 1)],
          );
        }
        await evidence(
          client,
          sellerOrder,
          { type: 'customer', id: customerId },
          correlationId,
          'PLACED',
        );
      }
      // « Acheter » orders only some lines: the rest of the cart stays for later.
      if (quote.onlyOfferIds?.length)
        await client.query(
          'DELETE FROM commerce.cart_items WHERE customer_id=$1 AND offer_id=ANY($2::uuid[])',
          [customerId, quote.onlyOfferIds],
        );
      else await client.query('DELETE FROM commerce.cart_items WHERE customer_id=$1', [customerId]);
      await client.query(
        'UPDATE commerce.carts SET row_version=row_version+1,updated_at=clock_timestamp() WHERE customer_id=$1',
        [customerId],
      );
      const order = await readOrder(client, customerId, id);
      if (!order) throw new Error('Order snapshot missing');
      return order;
    });
  }
  /**
   * An order the shop records itself (owner, 2026-12-22): a sale it received by phone, WhatsApp,
   * Instagram, Facebook or in its shop, for a guest client, at the prices it chose. Its stock is
   * reserved; the API then accepts it (pre-orders wait for the deposit like any other).
   */
  async createShopOrder(input: {
    sellerId: string;
    actorId: string;
    order: CreateShopOrderInput;
    correlationId: string;
  }): Promise<SellerOrder> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    const policy = this.policy;
    const live = policy.environment === 'live';
    const sellerId = UuidSchema.parse(input.sellerId);
    const actorId = UuidSchema.parse(input.actorId);
    CorrelationIdSchema.parse(input.correlationId);
    const order = CreateShopOrderInputSchema.parse(input.order);
    return transaction(this.pool, async (client) => {
      const shop = await client.query<{ name: string; status: string }>(
        'SELECT name,status FROM sellers.sellers WHERE id=$1 FOR UPDATE',
        [sellerId],
      );
      const shopRow = shop.rows[0];
      if (shopRow?.status !== 'APPROVED') throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const items = await shopItems(client, sellerId, order.items, realInventory(policy));
      const stopDesk = order.deliveryMode === 'STOP_DESK';
      const rate = stopDesk
        ? await resolveSellerStopDesk(client, sellerId, order.destinationId)
        : await resolveSellerDeliveryRate(client, sellerId, order.destinationId);
      if (!rate?.enabled) throw new DeliveryWriteError('DELIVERY_UNAVAILABLE');
      const itemsSubtotalMinor = items.reduce(
        (sum, item) => sum + item.unitPriceMinor * item.quantity,
        0,
      );
      const shippingFeeMinor = order.shippingFeeMinor ?? rate.shippingFeeMinor;
      const shopDiscount = shopDiscountOn(
        order.discount && discountInput(order.discount),
        itemsSubtotalMinor,
      );
      const legal = await client.query<{ legal: SellerOrderSnapshot['sellerLegal'] }>(
        `SELECT CASE WHEN legal_name IS NOT NULL AND register_kind IS NOT NULL
            AND register_number IS NOT NULL AND tax_id IS NOT NULL AND legal_address IS NOT NULL
            AND contact_phone IS NOT NULL AND contact_email IS NOT NULL
            THEN jsonb_build_object('legalName', legal_name, 'registerKind', register_kind,
              'registerNumber', register_number, 'taxId', tax_id, 'address', legal_address,
              'phone', contact_phone, 'email', contact_email) END AS legal
         FROM sellers.sellers WHERE id = $1`,
        [sellerId],
      );
      const snapshot = SellerOrderSnapshotSchema.parse({
        sellerId,
        sellerName: shopRow.name,
        items,
        itemsSubtotalMinor,
        shippingFeeMinor,
        totalMinor: itemsSubtotalMinor - (shopDiscount?.amountMinor ?? 0) + shippingFeeMinor,
        deliveryRate: {
          id: rate.id,
          version: rate.version,
          destination: rate.destination,
          codCollector: rate.codCollector,
          deliveryDays: rate.deliveryDays ?? null,
          ...(stopDesk ? { mode: 'STOP_DESK' as const } : {}),
        },
        sellerLegal: legal.rows[0]?.legal ?? null,
        discount: null,
        ...(shopDiscount ? { shopDiscount } : {}),
      });
      // The client is a guest (their orders move to their account once they verify this
      // phone, 000106); local tests keep their one fixture customer.
      const customerId =
        policy.environment === 'local' || policy.environment === 'test'
          ? policy.customerId
          : randomUUID();
      if (policy.environment !== 'local' && policy.environment !== 'test')
        await client.query(
          "INSERT INTO identity.users(id,status,preferred_locale,guest) VALUES($1,'ACTIVE','fr',true)",
          [customerId],
        );
      const now = await clock(client);
      const preorder = items.some((item) => item.preorder);
      const quote = CheckoutQuoteSchema.parse({
        id: randomUUID(),
        ...(preorder ? { preorderAccepted: true } : {}),
        cartVersion: 1,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 1000).toISOString(),
        currency: 'DZD',
        totalMinor: snapshot.totalMinor,
        dataClass: live ? 'live' : 'synthetic',
        paymentArrangement: live ? 'CASH_ON_DELIVERY' : 'TEST_ONLY_NO_PAYMENT',
        delivery: live ? 'SELLER_DELIVERY' : 'LOCAL_TEST_NO_SHIPMENT',
        destination: rate.destination,
        deliveryContact: order.contact,
        policy: {
          revision: live ? 'live-destination-cod-v1' : 'local-destination-cod-v2',
          shippingRule: 'ONE_SELLER_CHARGE_PER_ORDER_DESTINATION',
          codModel: 'SELLER_OR_COURIER_COLLECTS',
          acceptanceWindowSeconds: policy.acceptanceWindowSeconds,
        },
        sellers: [snapshot],
      });
      await client.query(
        'INSERT INTO commerce.checkout_quotes(id,customer_id,cart_version,snapshot,created_at,expires_at) VALUES($1,$2,1,$3,$4,$5)',
        [quote.id, customerId, JSON.stringify(quote), quote.createdAt, quote.expiresAt],
      );
      const orderId = randomUUID();
      await client.query(
        'INSERT INTO commerce.orders(id,customer_id,quote_id,payment_state,confirmation_required) VALUES($1,$2,$3,$4,false)',
        [orderId, customerId, quote.id, live ? 'CASH_ON_DELIVERY' : 'NOT_APPLICABLE_TEST'],
      );
      const sellerOrderId = randomUUID();
      await client.query(
        `INSERT INTO commerce.seller_orders(id,order_id,seller_id,snapshot,created_at,acceptance_deadline,source)
         VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [
          sellerOrderId,
          orderId,
          sellerId,
          JSON.stringify(snapshot),
          now.toISOString(),
          new Date(now.getTime() + policy.acceptanceWindowSeconds * 1000).toISOString(),
          order.source,
        ],
      );
      await reserveItems(client, sellerOrderId, sellerId, items, 0);
      if (order.note)
        await client.query(
          "INSERT INTO commerce.seller_order_notes(seller_order_id,author_id,kind,body) VALUES($1,$2,'NOTE',$3)",
          [sellerOrderId, actorId, order.note],
        );
      const created = await readSellerOrder(client, sellerId, sellerOrderId);
      if (!created) throw new Error('Shop order missing');
      await evidence(
        client,
        created,
        { type: 'seller_user', id: actorId },
        input.correlationId,
        'SHOP_CREATED',
      );
      return created;
    });
  }

  /**
   * The shop changes an order (owner, 2026-12-22): its products, prices, packs, discount and
   * delivery fee until it ships (and before a courier parcel is sent), its address and phone
   * until delivery. The previous version is kept with the reason; the client is told.
   */
  async editSellerOrder(input: {
    sellerOrderId: string;
    sellerId: string;
    actorId: string;
    edit: EditSellerOrderInput;
    correlationId: string;
  }): Promise<SellerOrder> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    const policy = this.policy;
    const id = UuidSchema.parse(input.sellerOrderId);
    const sellerId = UuidSchema.parse(input.sellerId);
    const actorId = UuidSchema.parse(input.actorId);
    CorrelationIdSchema.parse(input.correlationId);
    const edit = EditSellerOrderInputSchema.parse(input.edit);
    return transaction(this.pool, async (client) => {
      const located = await client.query<{
        order_id: string;
        customer_id: string;
        payment_state: string;
      }>(
        `SELECT so.order_id,o.customer_id,o.payment_state FROM commerce.seller_orders so
         JOIN commerce.orders o ON o.id=so.order_id WHERE so.id=$1 AND so.seller_id=$2`,
        [id, sellerId],
      );
      const owner = located.rows[0];
      if (!owner || !this.owns(owner.customer_id, owner.payment_state))
        throw new OrderWriteError('ORDER_NOT_FOUND');
      await client.query('SELECT id FROM commerce.orders WHERE id=$1 FOR UPDATE', [owner.order_id]);
      const shop = await client.query<{ status: string }>(
        'SELECT status FROM sellers.sellers WHERE id=$1 FOR UPDATE',
        [sellerId],
      );
      if (shop.rows[0]?.status !== 'APPROVED') throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const locked = await client.query<{ revision: number; delivery_contact: unknown }>(
        'SELECT revision,delivery_contact FROM commerce.seller_orders WHERE id=$1 FOR UPDATE',
        [id],
      );
      const current = await readSellerOrder(client, sellerId, id);
      const row = locked.rows[0];
      if (!current || !row) throw new OrderWriteError('ORDER_NOT_FOUND');
      if (current.version !== edit.expectedVersion)
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const changesItems =
        edit.items !== undefined ||
        edit.discount !== undefined ||
        edit.shippingFeeMinor !== undefined;
      const open = ['AWAITING_SELLER', 'ACCEPTED', 'PREPARING'].includes(current.status);
      if ((!open && current.status !== 'SHIPPED') || (changesItems && !open))
        throw new OrderWriteError('ORDER_EDIT_CLOSED');
      const revision = row.revision + 1;
      if (revision > 1000) throw new OrderWriteError('ORDER_EDIT_CLOSED');
      // A courier parcel was sent with the old amount to collect.
      if (changesItems) {
        const parcel = await client.query(
          'SELECT 1 FROM commerce.courier_parcels WHERE seller_order_id=$1',
          [id],
        );
        if (parcel.rowCount) throw new OrderWriteError('ORDER_EDIT_CLOSED');
      }
      const old = current.snapshot;
      let items = old.items;
      if (edit.items) {
        const before = new Map(old.items.map((item) => [item.offerId, item]));
        const offerIds = [...new Set([...before.keys(), ...edit.items.map((l) => l.offerId)])];
        await client.query(
          'SELECT id FROM offers.offers WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',
          [offerIds],
        );
        const fresh = await shopItems(
          client,
          sellerId,
          edit.items,
          realInventory(policy),
          new Set(before.keys()),
        );
        // A product already on the order keeps what the client saw (title, photo, delay).
        items = fresh.map((item) => {
          const was = before.get(item.offerId);
          if (!was) return item;
          const kept = { ...was, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor };
          delete kept.packSize;
          return item.packSize ? { ...kept, packSize: item.packSize } : kept;
        });
        const now = await clock(client);
        const active = await client.query<{ offer_id: string; quantity: number }>(
          `SELECT offer_id,quantity FROM commerce.stock_reservations
           WHERE seller_order_id=$1 AND released_at IS NULL AND consumed_at IS NULL`,
          [id],
        );
        for (const reservation of active.rows)
          await client.query(
            'UPDATE offers.offers SET available_quantity=available_quantity+$2,row_version=row_version+1 WHERE id=$1',
            [reservation.offer_id, reservation.quantity],
          );
        await client.query(
          `UPDATE commerce.stock_reservations SET released_at=$2
           WHERE seller_order_id=$1 AND released_at IS NULL AND consumed_at IS NULL`,
          [id, now],
        );
        await reserveItems(client, id, sellerId, items, revision);
      }
      const itemsSubtotalMinor = items.reduce(
        (sum, item) => sum + item.unitPriceMinor * item.quantity,
        0,
      );
      const shippingFeeMinor = edit.shippingFeeMinor ?? old.shippingFeeMinor;
      // A discount code of the online order stays, worked out again on the new items.
      const codeMinor = !old.discount
        ? 0
        : old.discount.percentOff === null
          ? Math.min(old.discount.amountMinor, itemsSubtotalMinor)
          : Math.floor((itemsSubtotalMinor * old.discount.percentOff) / 100);
      const code =
        old.discount && codeMinor >= 1 ? { ...old.discount, amountMinor: codeMinor } : null;
      const wanted =
        edit.discount === undefined
          ? old.shopDiscount
          : edit.discount === null
            ? undefined
            : discountInput(edit.discount);
      const shopDiscount = shopDiscountOn(wanted, itemsSubtotalMinor - (code?.amountMinor ?? 0));
      const rest = { ...old };
      delete rest.shopDiscount;
      delete rest.freeShipping;
      delete rest.discount;
      const snapshot = SellerOrderSnapshotSchema.parse({
        ...rest,
        items,
        itemsSubtotalMinor,
        shippingFeeMinor,
        totalMinor:
          itemsSubtotalMinor -
          (code?.amountMinor ?? 0) -
          (shopDiscount?.amountMinor ?? 0) +
          shippingFeeMinor,
        ...(old.discount !== undefined ? { discount: code } : {}),
        ...(old.freeShipping && shippingFeeMinor === 0 ? { freeShipping: true } : {}),
        ...(shopDiscount ? { shopDiscount } : {}),
      });
      // A pre-order's deposit never exceeds what the client owes.
      if (
        changesItems &&
        current.preorderImport &&
        snapshot.totalMinor < current.preorderImport.depositMinor
      )
        throw new OrderWriteError('DEPOSIT_REQUIRED');
      const next = changesItems ? snapshot : old;
      const contact = edit.contact
        ? DeliveryContactSchema.parse(edit.contact)
        : row.delivery_contact;
      await client.query(
        `INSERT INTO commerce.seller_order_revisions
           (seller_order_id,revision,previous_snapshot,previous_contact,reason,actor_id)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [
          id,
          revision,
          JSON.stringify(old),
          row.delivery_contact === null ? null : JSON.stringify(row.delivery_contact),
          edit.reason,
          actorId,
        ],
      );
      await client.query(
        `UPDATE commerce.seller_orders SET snapshot=$2,revision=$3,row_version=row_version+1,
           delivery_contact=$4 WHERE id=$1`,
        [id, JSON.stringify(next), revision, contact === null ? null : JSON.stringify(contact)],
      );
      const updated = await readSellerOrder(client, sellerId, id);
      if (!updated) throw new Error('Edited order missing');
      await evidence(
        client,
        updated,
        { type: 'seller_user', id: actorId },
        input.correlationId,
        'EDITED',
      );
      return (await readSellerOrder(client, sellerId, id)) as SellerOrder;
    });
  }
  /**
   * « Modifier le suivi » (owner, 2026-12-24): the shop adds or corrects the delivery company and
   * the tracking number while the parcel travels. The client is told; the history keeps the change.
   */
  async changeShipment(input: {
    sellerOrderId: string;
    sellerId: string;
    actorId: string;
    change: ChangeShipmentInput;
    correlationId: string;
  }): Promise<SellerOrder> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    const id = UuidSchema.parse(input.sellerOrderId);
    const sellerId = UuidSchema.parse(input.sellerId);
    const actorId = UuidSchema.parse(input.actorId);
    CorrelationIdSchema.parse(input.correlationId);
    const { expectedVersion, shipment } = ChangeShipmentInputSchema.parse(input.change);
    return transaction(this.pool, async (client) => {
      const located = await client.query<{
        order_id: string;
        customer_id: string;
        payment_state: string;
      }>(
        `SELECT so.order_id,o.customer_id,o.payment_state FROM commerce.seller_orders so
         JOIN commerce.orders o ON o.id=so.order_id WHERE so.id=$1 AND so.seller_id=$2`,
        [id, sellerId],
      );
      const owner = located.rows[0];
      if (!owner || !this.owns(owner.customer_id, owner.payment_state))
        throw new OrderWriteError('ORDER_NOT_FOUND');
      await client.query('SELECT id FROM commerce.orders WHERE id=$1 FOR UPDATE', [owner.order_id]);
      await client.query('SELECT id FROM commerce.seller_orders WHERE id=$1 FOR UPDATE', [id]);
      const current = await readSellerOrder(client, sellerId, id);
      if (!current?.shipment) throw new OrderWriteError('ORDER_STATE_CONFLICT');
      // Sent twice, or nothing changed.
      if (
        current.status === 'SHIPPED' &&
        current.shipment.carrier === shipment.carrier &&
        current.shipment.trackingReference === shipment.trackingReference
      )
        return current;
      if (
        current.status !== 'SHIPPED' ||
        current.version !== expectedVersion ||
        current.shipment.method !== shipment.method
      )
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      await client.query(
        'UPDATE commerce.seller_orders SET shipment=$2,row_version=row_version+1 WHERE id=$1',
        [id, JSON.stringify(shipment)],
      );
      const updated = await readSellerOrder(client, sellerId, id);
      if (!updated) throw new Error('Order with new tracking missing');
      await evidence(
        client,
        updated,
        { type: 'seller_user', id: actorId },
        input.correlationId,
        'TRACKING_CHANGED',
      );
      return (await readSellerOrder(client, sellerId, id)) as SellerOrder;
    });
  }
  async getCustomerOrder(customerId: string, id: string) {
    return readOrder(this.pool, UuidSchema.parse(customerId), UuidSchema.parse(id));
  }
  /** Whether this customer already placed an order from the quote (retry detection). */
  async hasOrderForQuote(customerId: string, quoteId: string): Promise<boolean> {
    const result = await this.pool.query(
      'SELECT 1 FROM commerce.orders WHERE customer_id=$1 AND quote_id=$2',
      [UuidSchema.parse(customerId), UuidSchema.parse(quoteId)],
    );
    return result.rowCount === 1;
  }

  /** Newest first; `limit` (1–50) keeps light callers from reading every order. */
  async listCustomerOrders(customerId: string, limit = 50): Promise<CustomerOrder[]> {
    const ids = await this.pool.query<{ id: string }>(
      'SELECT id FROM commerce.orders WHERE customer_id=$1 ORDER BY created_at DESC,id LIMIT $2',
      [UuidSchema.parse(customerId), Math.min(50, Math.max(1, Math.trunc(limit)))],
    );
    const orders = await Promise.all(
      ids.rows.map((row) => readOrder(this.pool, customerId, row.id)),
    );
    return orders.filter((order): order is CustomerOrder => order !== null);
  }
  /** Newest first; optionally only some statuses (e.g. every open order), at most 500. */
  /**
   * The seller's orders, newest first. `before` (an order id from the previous page) continues
   * the list after that order; an id that is not one of this seller's orders gives an empty page.
   */
  async listSellerOrders(
    sellerId: string,
    statuses: readonly SellerOrder['status'][] | null = null,
    limit = 100,
    before: string | null = null,
  ): Promise<SellerOrder[]> {
    const result = await this.pool.query<{ order: unknown }>(
      `SELECT ${SELLER_JSON} AS "order" FROM commerce.seller_orders so
       LEFT JOIN commerce.seller_orders cursor ON cursor.id=$4::uuid AND cursor.seller_id=$1
       WHERE so.seller_id=$1 AND ($2::text[] IS NULL OR so.status = ANY($2::text[]))
         AND ($4::uuid IS NULL OR so.created_at < cursor.created_at
              OR (so.created_at = cursor.created_at AND so.id > cursor.id))
       ORDER BY so.created_at DESC,so.id LIMIT $3`,
      [
        UuidSchema.parse(sellerId),
        statuses,
        Math.min(Math.max(1, Math.trunc(limit)), 500),
        before === null ? null : UuidSchema.parse(before),
      ],
    );
    return result.rows.map((row) => SellerOrderSchema.parse(row.order));
  }
  async getSellerOrder(sellerId: string, id: string) {
    return readSellerOrder(this.pool, UuidSchema.parse(sellerId), UuidSchema.parse(id));
  }

  /**
   * The shop's open pre-orders (owner, 2026-12-20): waiting for acceptance, then on the import
   * list until they arrived and the shop starts preparing them. Oldest first, at most 500.
   */
  async listSellerPreorders(sellerId: string): Promise<SellerOrder[]> {
    const result = await this.pool.query<{ order: unknown }>(
      `SELECT ${SELLER_JSON} AS "order" FROM commerce.seller_orders so
       WHERE so.seller_id=$1 AND so.status IN ('AWAITING_SELLER','ACCEPTED')
         AND EXISTS (SELECT 1 FROM jsonb_array_elements(so.snapshot->'items') i
           WHERE jsonb_typeof(i->'preorder')='object')
       ORDER BY so.created_at,so.id LIMIT 500`,
      [UuidSchema.parse(sellerId)],
    );
    return result.rows.map((row) => SellerOrderSchema.parse(row.order));
  }

  /**
   * Moves accepted pre-orders one stage forward (TO_BUY → BOUGHT → ARRIVED); each client is told.
   * All or nothing: every id must be this shop's accepted pre-order at the previous stage.
   */
  async setPreorderStage(input: {
    sellerId: string;
    actorId: string;
    sellerOrderIds: readonly string[];
    stage: 'BOUGHT' | 'ARRIVED';
    correlationId: string;
  }): Promise<SellerOrder[]> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    const sellerId = UuidSchema.parse(input.sellerId);
    UuidSchema.parse(input.actorId);
    CorrelationIdSchema.parse(input.correlationId);
    const ids = [...new Set(input.sellerOrderIds.map((id) => UuidSchema.parse(id)))];
    if (ids.length === 0 || ids.length > 200) throw new OrderWriteError('ORDER_STATE_CONFLICT');
    const from = input.stage === 'BOUGHT' ? 'TO_BUY' : 'BOUGHT';
    return transaction(this.pool, async (client) => {
      const rows = await client.query<{
        seller_order_id: string;
        order_id: string;
        customer_id: string;
        payment_state: string;
      }>(
        `SELECT pi.seller_order_id, so.order_id, o.customer_id, o.payment_state
           FROM commerce.preorder_imports pi
           JOIN commerce.seller_orders so ON so.id=pi.seller_order_id
           JOIN commerce.orders o ON o.id=so.order_id
          WHERE pi.seller_order_id = ANY($1::uuid[]) AND pi.seller_id=$2 AND pi.stage=$3
            AND so.status='ACCEPTED'
          ORDER BY pi.seller_order_id FOR UPDATE OF pi`,
        [ids, sellerId, from],
      );
      if (
        rows.rowCount !== ids.length ||
        rows.rows.some((row) => !this.owns(row.customer_id, row.payment_state))
      )
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const now = await clock(client);
      await client.query(
        `UPDATE commerce.preorder_imports SET stage=$2,
           bought_at=CASE WHEN $2='BOUGHT' THEN $3 ELSE bought_at END,
           arrived_at=CASE WHEN $2='ARRIVED' THEN $3 ELSE arrived_at END
         WHERE seller_order_id = ANY($1::uuid[])`,
        [ids, input.stage, now],
      );
      const updated: SellerOrder[] = [];
      for (const row of rows.rows) {
        const order = await readSellerOrder(client, sellerId, row.seller_order_id);
        if (!order) throw new Error('Pre-order missing');
        const event = EventEnvelopeSchema.parse({
          eventId: randomUUID(),
          eventType: 'seller_order.import_stage',
          eventVersion: 1,
          occurredAt: now.toISOString(),
          producer: 'atlas-api',
          aggregateType: 'preorder_import',
          aggregateId: order.id,
          aggregateVersion: input.stage === 'BOUGHT' ? 1 : 2,
          correlationId: input.correlationId,
          causationId: null,
          actor: { type: 'seller_user', id: input.actorId },
          data: {
            orderId: order.orderId,
            sellerOrderId: order.id,
            sellerId,
            stage: input.stage,
            dataClass: order.dataClass,
          },
        });
        await client.query(
          `INSERT INTO platform.audit_events(occurred_at,actor_type,actor_id,scope_snapshot,action,outcome,entity_type,entity_id,entity_version,correlation_id,after_data)
           VALUES($1,'seller_user',$2,$3,$4,'SUCCEEDED','seller_order',$5,$6,$7,$8)`,
          [
            now,
            input.actorId,
            JSON.stringify({ type: 'SELLER', id: sellerId }),
            event.eventType,
            order.id,
            order.version,
            input.correlationId,
            JSON.stringify(event.data),
          ],
        );
        await client.query(
          `INSERT INTO platform.outbox_events(event_id,event_type,event_version,producer,aggregate_type,aggregate_id,aggregate_version,payload,actor_type,actor_id,correlation_id,occurred_at)
           VALUES($1,$2,1,'atlas-api','preorder_import',$3,$4,$5,'seller_user',$6,$7,$8)`,
          [
            event.eventId,
            event.eventType,
            order.id,
            event.aggregateVersion,
            JSON.stringify(event.data),
            input.actorId,
            input.correlationId,
            now,
          ],
        );
        updated.push(order);
      }
      return updated;
    });
  }

  async closeSellerOrder(input: {
    sellerOrderId: string;
    actor: Actor;
    scopeId?: string;
    expectedVersion: number;
    reason: 'CUSTOMER_CANCELLED' | 'SELLER_REJECTED' | 'DEADLINE_EXPIRED' | 'NOT_CONFIRMED';
    rejectionReason?: SellerRejectionReason;
    correlationId: string;
  }): Promise<SellerOrder> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    if (
      input.reason === 'SELLER_REJECTED' &&
      !SellerRejectionReasonSchema.safeParse(input.rejectionReason).success
    )
      throw new OrderWriteError('ORDER_STATE_CONFLICT');
    UuidSchema.parse(input.sellerOrderId);
    UuidSchema.parse(input.actor.id);
    CorrelationIdSchema.parse(input.correlationId);
    if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1)
      throw new OrderWriteError('ORDER_STATE_CONFLICT');
    if (
      (input.reason === 'CUSTOMER_CANCELLED' && input.actor.type !== 'customer') ||
      (input.reason === 'SELLER_REJECTED' && input.actor.type !== 'seller_user') ||
      ((input.reason === 'DEADLINE_EXPIRED' || input.reason === 'NOT_CONFIRMED') &&
        input.actor.type !== 'service')
    )
      throw new OrderWriteError('ORDER_NOT_FOUND');
    return transaction(this.pool, async (client) => {
      const located = await client.query<{
        order_id: string;
        seller_id: string;
        customer_id: string;
        payment_state: string;
      }>(
        `SELECT so.order_id,so.seller_id,o.customer_id,o.payment_state FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id
        WHERE so.id=$1 AND (($2='customer' AND o.customer_id=$3) OR ($2='seller_user' AND so.seller_id=$4) OR $2='service')`,
        [input.sellerOrderId, input.actor.type, input.actor.id, input.scopeId ?? null],
      );
      const owner = located.rows[0];
      if (!owner || !this.owns(owner.customer_id, owner.payment_state))
        throw new OrderWriteError('ORDER_NOT_FOUND');
      await client.query('SELECT id FROM commerce.orders WHERE id=$1 FOR UPDATE', [owner.order_id]);
      await client.query('SELECT id FROM sellers.sellers WHERE id=$1 FOR UPDATE', [
        owner.seller_id,
      ]);
      await client.query('SELECT id FROM commerce.seller_orders WHERE id=$1 FOR UPDATE', [
        input.sellerOrderId,
      ]);
      const current = await readSellerOrder(client, owner.seller_id, input.sellerOrderId);
      if (!current) throw new OrderWriteError('ORDER_NOT_FOUND');
      const status =
        input.reason === 'CUSTOMER_CANCELLED'
          ? 'CANCELLED'
          : input.reason === 'SELLER_REJECTED'
            ? 'REJECTED'
            : 'EXPIRED';
      if (current.status === status) {
        if (status === 'REJECTED' && current.rejectionReason !== input.rejectionReason)
          throw new OrderWriteError('ORDER_STATE_CONFLICT');
        return current;
      }
      // The client may cancel an accepted pre-order until the shop marks it bought.
      // An order the shop changed: the client may cancel it until it ships (owner, 2026-12-22).
      const parcel =
        status === 'CANCELLED' && current.edits?.length
          ? await client.query('SELECT 1 FROM commerce.courier_parcels WHERE seller_order_id=$1', [
              current.id,
            ])
          : null;
      const cancellable =
        current.status === 'AWAITING_SELLER' ||
        (status === 'CANCELLED' &&
          current.status === 'ACCEPTED' &&
          current.preorderImport?.stage === 'TO_BUY') ||
        (status === 'CANCELLED' &&
          (current.status === 'ACCEPTED' || current.status === 'PREPARING') &&
          !current.preorderImport &&
          parcel !== null &&
          parcel.rowCount === 0);
      if (!cancellable || current.version !== input.expectedVersion)
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const now = await clock(client);
      if (status === 'EXPIRED' && new Date(current.acceptanceDeadline).getTime() > now.getTime())
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const reservations = await client.query<{ offer_id: string; quantity: number }>(
        `SELECT r.offer_id,r.quantity FROM commerce.stock_reservations r JOIN offers.offers o ON o.id=r.offer_id
        WHERE r.seller_order_id=$1 AND r.released_at IS NULL ORDER BY o.id FOR UPDATE OF o,r`,
        [current.id],
      );
      for (const reservation of reservations.rows)
        await client.query(
          'UPDATE offers.offers SET available_quantity=available_quantity+$2,row_version=row_version+1 WHERE id=$1',
          [reservation.offer_id, reservation.quantity],
        );
      await client.query(
        'UPDATE commerce.stock_reservations SET released_at=$2 WHERE seller_order_id=$1 AND released_at IS NULL',
        [current.id, now],
      );
      await client.query(
        'UPDATE commerce.seller_orders SET status=$2,row_version=row_version+1,closed_at=$3,rejection_reason=$4 WHERE id=$1',
        [current.id, status, now, status === 'REJECTED' ? input.rejectionReason : null],
      );
      const updated = await readSellerOrder(client, owner.seller_id, current.id);
      if (!updated) throw new Error('Seller order missing');
      await evidence(
        client,
        updated,
        input.actor,
        input.correlationId,
        input.rejectionReason ?? input.reason,
      );
      return (await readSellerOrder(client, owner.seller_id, current.id)) as SellerOrder;
    });
  }
  async processSellerOrder(input: {
    sellerOrderId: string;
    sellerId: string;
    actorId: string;
    command: ProcessSellerOrderInput;
    correlationId: string;
  }): Promise<SellerOrder> {
    const command = ProcessSellerOrderInputSchema.parse(input.command);
    return this.transition({
      id: input.sellerOrderId,
      scopeId: input.sellerId,
      actor: { type: 'seller_user', id: input.actorId },
      command,
      correlationId: input.correlationId,
    });
  }
  async confirmDelivery(input: {
    sellerOrderId: string;
    customerId: string;
    expectedVersion: number;
    correlationId: string;
  }): Promise<SellerOrder> {
    return this.transition({
      id: input.sellerOrderId,
      actor: { type: 'customer', id: input.customerId },
      command: { action: 'CONFIRM_DELIVERY', expectedVersion: input.expectedVersion },
      correlationId: input.correlationId,
    });
  }
  private async transition(input: {
    id: string;
    scopeId?: string;
    actor: Actor;
    command: ProcessSellerOrderInput | { action: 'CONFIRM_DELIVERY'; expectedVersion: number };
    correlationId: string;
    /** Recorded in the history instead of the action (the automatic confirmation). */
    reason?: 'AUTO_CONFIRMED';
  }): Promise<SellerOrder> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    UuidSchema.parse(input.id);
    UuidSchema.parse(input.actor.id);
    CorrelationIdSchema.parse(input.correlationId);
    if (!Number.isSafeInteger(input.command.expectedVersion) || input.command.expectedVersion < 1)
      throw new OrderWriteError('ORDER_STATE_CONFLICT');
    const flow = {
      ACCEPT: ['AWAITING_SELLER', 'ACCEPTED'],
      PREPARE: ['ACCEPTED', 'PREPARING'],
      SHIP: ['PREPARING', 'SHIPPED'],
      REPORT_DELIVERY: ['SHIPPED', 'DELIVERY_REPORTED'],
      REPORT_DELIVERY_FAILED: ['SHIPPED', 'DELIVERY_FAILED'],
      CONFIRM_DELIVERY: ['DELIVERY_REPORTED', 'DELIVERED'],
    } as const;
    const [from, to] = flow[input.command.action];
    return transaction(this.pool, async (client) => {
      const located = await client.query<{
        order_id: string;
        seller_id: string;
        customer_id: string;
        payment_state: string;
      }>(
        `SELECT so.order_id,so.seller_id,o.customer_id,o.payment_state FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id WHERE so.id=$1 AND (($2='customer' AND o.customer_id=$3) OR ($2='seller_user' AND so.seller_id=$4) OR ($2='service' AND $5::boolean))`,
        [
          input.id,
          input.actor.type,
          input.actor.id,
          input.scopeId ?? null,
          input.reason === 'AUTO_CONFIRMED',
        ],
      );
      const owner = located.rows[0];
      if (!owner || !this.owns(owner.customer_id, owner.payment_state))
        throw new OrderWriteError('ORDER_NOT_FOUND');
      await client.query('SELECT id FROM commerce.orders WHERE id=$1 FOR UPDATE', [owner.order_id]);
      const seller = await client.query<{ status: string }>(
        'SELECT status FROM sellers.sellers WHERE id=$1 FOR UPDATE',
        [owner.seller_id],
      );
      if (input.actor.type === 'seller_user' && seller.rows[0]?.status !== 'APPROVED')
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      await client.query('SELECT id FROM commerce.seller_orders WHERE id=$1 FOR UPDATE', [
        input.id,
      ]);
      const current = await readSellerOrder(client, owner.seller_id, input.id);
      if (!current) throw new OrderWriteError('ORDER_NOT_FOUND');
      if (current.status === to && current.version === input.command.expectedVersion + 1) {
        if (
          input.command.action === 'SHIP' &&
          JSON.stringify(current.shipment) !== JSON.stringify(input.command.shipment)
        )
          throw new OrderWriteError('ORDER_STATE_CONFLICT');
        return current;
      }
      if (current.status !== from || current.version !== input.command.expectedVersion)
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const now = await clock(client);
      if (
        input.command.action === 'ACCEPT' &&
        new Date(current.acceptanceDeadline).getTime() <= now.getTime()
      )
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      // No acceptance before the shop confirmed with the client by phone or WhatsApp (owner,
      // 2026-12-18; the client's own click is not enough), nor after « Ce n'est pas moi ».
      if (
        input.command.action === 'ACCEPT' &&
        current.customerConfirmation &&
        (!current.customerConfirmation.shopConfirmedAt || current.customerConfirmation.disowned)
      )
        throw new OrderWriteError('CUSTOMER_CONFIRMATION_REQUIRED');
      if (input.command.action === 'SHIP') {
        const expectedMethod =
          current.dataClass === 'live' ? 'SELLER_ARRANGED' : 'SELLER_ARRANGED_TEST';
        if (input.command.shipment.method !== expectedMethod)
          throw new OrderWriteError('ORDER_STATE_CONFLICT');
        const consumed = await client.query(
          'UPDATE commerce.stock_reservations SET consumed_at=$2 WHERE seller_order_id=$1 AND released_at IS NULL AND consumed_at IS NULL',
          [current.id, now],
        );
        if (consumed.rowCount !== current.snapshot.items.length)
          throw new OrderWriteError('ORDER_STATE_CONFLICT');
      }
      // A pre-order is accepted with the deposit the shop received (owner, 2026-12-20).
      const preorder = current.snapshot.items.some((item) => item.preorder);
      if (input.command.action === 'ACCEPT') {
        const deposit = input.command.depositMinor;
        if (preorder && (deposit === undefined || deposit > current.snapshot.totalMinor))
          throw new OrderWriteError('DEPOSIT_REQUIRED');
        if (!preorder && deposit !== undefined) throw new OrderWriteError('ORDER_STATE_CONFLICT');
      }
      // A pre-order is prepared only once it arrived in Algeria.
      if (input.command.action === 'PREPARE' && current.preorderImport?.stage !== undefined)
        if (current.preorderImport.stage !== 'ARRIVED')
          throw new OrderWriteError('PREORDER_NOT_ARRIVED');
      // The courier for this order, chosen at acceptance (owner, 2026-12-12).
      if (input.command.action === 'ACCEPT') {
        const sellerRow = await client.query<{ default_carrier: CarrierChoice | null }>(
          'SELECT default_carrier FROM sellers.sellers WHERE id=$1',
          [owner.seller_id],
        );
        const wanted = input.command.carrier ??
          sellerRow.rows[0]?.default_carrier ?? { kind: 'SHOP' as const };
        let choice = CarrierChoiceSchema.parse(wanted);
        let label = await carrierLabel(client, owner.seller_id, choice);
        // A default that no longer exists (account removed) falls back to the shop's delivery.
        if (label === null && !input.command.carrier) {
          choice = { kind: 'SHOP' };
          label = await carrierLabel(client, owner.seller_id, choice);
        }
        if (label === null) throw new OrderWriteError('ORDER_STATE_CONFLICT');
        await client.query(
          `INSERT INTO commerce.seller_order_carriers (seller_order_id, choice, label, chosen_by)
           VALUES ($1,$2,$3,$4) ON CONFLICT (seller_order_id) DO NOTHING`,
          [current.id, JSON.stringify(choice), label, input.actor.id],
        );
        if (input.command.rememberDefault)
          await client.query('UPDATE sellers.sellers SET default_carrier=$2 WHERE id=$1', [
            owner.seller_id,
            JSON.stringify(choice),
          ]);
      }
      if (input.command.action === 'ACCEPT' && input.command.depositMinor !== undefined)
        await client.query(
          `INSERT INTO commerce.preorder_imports (seller_order_id, seller_id, deposit_minor)
           VALUES ($1,$2,$3)`,
          [current.id, owner.seller_id, input.command.depositMinor],
        );
      // The parcel comes back: followed until received or lost, so nothing is lost (2026-12-24).
      const failure =
        input.command.action === 'REPORT_DELIVERY_FAILED'
          ? (input.command.failureReason ?? 'OTHER')
          : null;
      if (failure !== null)
        await client.query(
          `INSERT INTO commerce.parcel_returns (seller_order_id, seller_id, reason, opened_at)
           VALUES ($1,$2,$3,$4)`,
          [current.id, owner.seller_id, failure, now],
        );
      await client.query(
        'UPDATE commerce.seller_orders SET status=$2,row_version=row_version+1,shipment=$3,closed_at=$4 WHERE id=$1',
        [
          current.id,
          to,
          input.command.action === 'SHIP'
            ? JSON.stringify(input.command.shipment)
            : current.shipment,
          ['DELIVERED', 'DELIVERY_FAILED'].includes(to) ? now : null,
        ],
      );
      const updated = await readSellerOrder(client, owner.seller_id, current.id);
      if (!updated) throw new Error('Order transition missing');
      await evidence(
        client,
        updated,
        input.actor,
        input.correlationId,
        input.reason ?? (failure === null ? input.command.action : failureHistoryReason(failure)),
      );
      return (await readSellerOrder(client, owner.seller_id, current.id)) as SellerOrder;
    });
  }
  /**
   * Reported deliveries nobody confirmed within 7 days become delivered (owner, 2026-12-11).
   * Not while the customer has an open help case on the order: the problem is settled first.
   */
  async confirmDueDeliveries(asOf?: Date): Promise<number> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    const policy = this.policy;
    const scope =
      policy.environment === 'live'
        ? `o.payment_state='CASH_ON_DELIVERY'`
        : policy.environment === 'pilot'
          ? `o.payment_state='NOT_APPLICABLE_TEST'`
          : `o.payment_state='NOT_APPLICABLE_TEST' AND o.customer_id=$3`;
    const due = await this.pool.query<{ id: string; row_version: number }>(
      `SELECT so.id,so.row_version FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id
       JOIN commerce.seller_order_history h ON h.seller_order_id=so.id AND h.version=so.row_version
       WHERE so.status='DELIVERY_REPORTED' AND h.status='DELIVERY_REPORTED'
         AND h.occurred_at <= COALESCE($2::timestamptz, clock_timestamp()) - make_interval(days => $1)
         AND NOT EXISTS (SELECT 1 FROM commerce.support_cases c
           WHERE c.seller_order_id=so.id AND c.status<>'RESOLVED')
         AND ${scope}
       ORDER BY h.occurred_at,so.id LIMIT 100`,
      // `asOf` (tests only) stands for the current time.
      policy.environment === 'local' || policy.environment === 'test'
        ? [DELIVERY_AUTO_CONFIRM_DAYS, asOf ?? null, policy.customerId]
        : [DELIVERY_AUTO_CONFIRM_DAYS, asOf ?? null],
    );
    let count = 0;
    for (const row of due.rows) {
      try {
        await this.transition({
          id: row.id,
          actor: { type: 'service', id: '70000000-0000-4000-8000-000000000090' },
          command: { action: 'CONFIRM_DELIVERY', expectedVersion: row.row_version },
          correlationId: randomUUID(),
          reason: 'AUTO_CONFIRMED',
        });
        count++;
      } catch (error) {
        if (!(error instanceof OrderWriteError && error.code === 'ORDER_STATE_CONFLICT'))
          throw error;
      }
    }
    return count;
  }
  /**
   * The shop records that the client confirmed the order by phone or WhatsApp (2026-12-12;
   * required before « Accepter » since 2026-12-18): only on its own order still waiting, placed
   * under the rule, and not disowned by the client. Also kept in the team's follow-up.
   */
  async confirmForCustomer(input: {
    sellerOrderId: string;
    sellerId: string;
    actorId: string;
    correlationId: string;
    channel?: 'PHONE' | 'WHATSAPP';
    note?: string;
  }): Promise<SellerOrder> {
    UuidSchema.parse(input.sellerOrderId);
    UuidSchema.parse(input.actorId);
    CorrelationIdSchema.parse(input.correlationId);
    return transaction(this.pool, async (client) => {
      await client.query(
        'SELECT id FROM commerce.seller_orders WHERE id=$1 AND seller_id=$2 FOR UPDATE',
        [input.sellerOrderId, input.sellerId],
      );
      const current = await readSellerOrder(client, input.sellerId, input.sellerOrderId);
      if (!current) throw new OrderWriteError('ORDER_NOT_FOUND');
      if (current.customerConfirmation?.shopConfirmedAt) return current;
      if (
        current.status !== 'AWAITING_SELLER' ||
        !current.customerConfirmation ||
        current.customerConfirmation.disowned
      )
        throw new OrderWriteError('ORDER_STATE_CONFLICT');
      const channel = input.channel ?? 'PHONE';
      await client.query(
        `INSERT INTO commerce.seller_order_confirmations (seller_order_id, confirmed_by, channel)
         VALUES ($1, $2, $3) ON CONFLICT (seller_order_id) DO NOTHING`,
        [current.id, input.actorId, channel],
      );
      await client.query(
        `INSERT INTO commerce.seller_order_notes (seller_order_id, author_id, kind, body)
         VALUES ($1, $2, $3, $4)`,
        [
          current.id,
          input.actorId,
          channel === 'WHATSAPP' ? 'WHATSAPP_CONFIRMED' : 'CALL_CONFIRMED',
          input.note?.trim() || null,
        ],
      );
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type,actor_id,scope_snapshot,action,outcome,entity_type,entity_id,correlation_id)
         VALUES ('seller_user',$1,$2,'seller_order.customer_confirmed_by_shop','SUCCEEDED',
           'seller_order',$3,$4)`,
        [
          input.actorId,
          JSON.stringify({ type: 'SELLER', id: input.sellerId }),
          current.id,
          input.correlationId,
        ],
      );
      return (await readSellerOrder(client, input.sellerId, current.id)) as SellerOrder;
    });
  }

  /**
   * The client answers from their own order (site or app), like the link they received: the
   * first answer stays. Only on their order placed under the rule.
   */
  async answerConfirmation(input: {
    orderId: string;
    customerId: string;
    answer: 'CONFIRMED' | 'DISOWNED';
  }): Promise<CustomerOrder> {
    UuidSchema.parse(input.orderId);
    UuidSchema.parse(input.customerId);
    const owned = await this.pool.query<{ payment_state: string; required: boolean }>(
      `SELECT payment_state, confirmation_required AS required FROM commerce.orders
       WHERE id=$1 AND customer_id=$2`,
      [input.orderId, input.customerId],
    );
    const row = owned.rows[0];
    if (!row || !this.owns(input.customerId, row.payment_state))
      throw new OrderWriteError('ORDER_NOT_FOUND');
    if (!row.required) throw new OrderWriteError('ORDER_STATE_CONFLICT');
    await this.pool.query(
      `INSERT INTO commerce.order_confirmations (order_id, answer, answered_at)
       VALUES ($1, $2, clock_timestamp())
       ON CONFLICT (order_id) DO UPDATE SET answer = EXCLUDED.answer,
         answered_at = EXCLUDED.answered_at
         WHERE order_confirmations.answer IS NULL`,
      [input.orderId, input.answer],
    );
    const order = await readOrder(this.pool, input.customerId, input.orderId);
    if (!order) throw new OrderWriteError('ORDER_NOT_FOUND');
    return order;
  }

  /** The couriers a shop may ship with, and its default (owner, 2026-12-12). */
  async sellerCarriers(sellerId: string): Promise<SellerCarriers> {
    UuidSchema.parse(sellerId);
    const own = await this.pool.query<{ provider: 'yalidine' | 'ecotrack'; host: string | null }>(
      'SELECT provider, host FROM sellers.courier_accounts WHERE seller_id=$1 ORDER BY provider',
      [sellerId],
    );
    const atlas = await this.pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM platform.courier_accounts WHERE enabled ORDER BY name',
    );
    const row = await this.pool.query<{ default_carrier: CarrierChoice | null }>(
      'SELECT default_carrier FROM sellers.sellers WHERE id=$1',
      [sellerId],
    );
    const options: SellerCarriers['options'] = [
      ...own.rows.map((account) => ({
        choice: { kind: 'OWN' as const, provider: account.provider },
        label: account.provider === 'yalidine' ? 'Yalidine' : `EcoTrack (${account.host ?? ''})`,
      })),
      ...atlas.rows.map((account) => ({
        choice: { kind: 'ATLAS' as const, accountId: account.id },
        label: `Atlas DZ · ${account.name}`,
      })),
      { choice: { kind: 'SHOP' as const }, label: 'Livraison par la boutique' },
    ];
    const saved = row.rows[0]?.default_carrier ?? null;
    const valid = saved && CarrierChoiceSchema.safeParse(saved).success ? saved : null;
    return { options, default: valid };
  }

  async setDefaultCarrier(sellerId: string, choice: CarrierChoice): Promise<SellerCarriers> {
    UuidSchema.parse(sellerId);
    const parsed = CarrierChoiceSchema.parse(choice);
    if ((await carrierLabel(this.pool, sellerId, parsed)) === null)
      throw new OrderWriteError('ORDER_STATE_CONFLICT');
    await this.pool.query('UPDATE sellers.sellers SET default_carrier=$2 WHERE id=$1', [
      sellerId,
      JSON.stringify(parsed),
    ]);
    return this.sellerCarriers(sellerId);
  }

  /** A shop's free shipping (owner, 2026-12-12); off when never set. */
  async getFreeShipping(sellerId: string): Promise<FreeShipping> {
    UuidSchema.parse(sellerId);
    const row = await this.pool.query<{
      enabled: boolean;
      min: string;
      modes: 'BOTH' | 'HOME' | 'DESK';
      wilaya_ids: string[];
      commune_ids: string[];
    }>(
      `SELECT enabled, min_subtotal_minor AS min, modes, wilaya_ids, commune_ids
       FROM sellers.free_shipping WHERE seller_id = $1`,
      [sellerId],
    );
    const found = row.rows[0];
    return found
      ? {
          enabled: found.enabled,
          minSubtotalMinor: Number(found.min),
          modes: found.modes,
          wilayaIds: found.wilaya_ids,
          communeIds: found.commune_ids,
        }
      : { enabled: false, minSubtotalMinor: 0, modes: 'BOTH', wilayaIds: [] };
  }

  async setFreeShipping(
    sellerId: string,
    input: FreeShipping,
    actor: { type: 'seller_user' | 'staff'; id: string },
    correlationId: string,
  ): Promise<FreeShipping> {
    UuidSchema.parse(sellerId);
    const data = FreeShippingSchema.parse(input);
    CorrelationIdSchema.parse(correlationId);
    return transaction(this.pool, async (client) => {
      const wilayas = [...new Set(data.wilayaIds)];
      if (wilayas.length > 0) {
        const known = await client.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM locations.wilayas WHERE id = ANY($1::uuid[])',
          [wilayas],
        );
        if (known.rows[0]?.n !== wilayas.length) throw new OrderWriteError('ORDER_STATE_CONFLICT');
      }
      const communes = data.communeIds && [...new Set(data.communeIds)];
      if (communes && communes.length > 0) {
        const known = await client.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM locations.communes WHERE id = ANY($1::uuid[])',
          [communes],
        );
        if (known.rows[0]?.n !== communes.length) throw new OrderWriteError('ORDER_STATE_CONFLICT');
      }
      const saved = await client.query<{ commune_ids: string[] }>(
        `INSERT INTO sellers.free_shipping
           (seller_id, enabled, min_subtotal_minor, modes, wilaya_ids, commune_ids)
         VALUES ($1, $2, $3, $4, $5::uuid[], COALESCE($6::uuid[], '{}'))
         ON CONFLICT (seller_id) DO UPDATE SET enabled = EXCLUDED.enabled,
           min_subtotal_minor = EXCLUDED.min_subtotal_minor, modes = EXCLUDED.modes,
           wilaya_ids = EXCLUDED.wilaya_ids,
           -- An app that does not know the communes leaves them as they are.
           commune_ids = COALESCE($6::uuid[], free_shipping.commune_ids),
           updated_at = clock_timestamp()
         RETURNING commune_ids`,
        [sellerId, data.enabled, data.minSubtotalMinor, data.modes, wilayas, communes ?? null],
      );
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type,actor_id,scope_snapshot,action,outcome,entity_type,entity_id,correlation_id,after_data)
         VALUES ($1,$2,$3,'seller.free_shipping_set','SUCCEEDED','seller',$4,$5,$6)`,
        [
          actor.type,
          actor.id,
          JSON.stringify(
            actor.type === 'staff' ? { type: 'GLOBAL' } : { type: 'SELLER', id: sellerId },
          ),
          sellerId,
          correlationId,
          JSON.stringify(data),
        ],
      );
      return { ...data, wilayaIds: wilayas, communeIds: saved.rows[0]?.commune_ids ?? [] };
    });
  }

  async expireDue(): Promise<number> {
    if (!this.policy) throw new OrderWriteError('CHECKOUT_DISABLED');
    const policy = this.policy;
    const due = await this.pool.query<{ id: string; row_version: number; unconfirmed: boolean }>(
      policy.environment === 'live'
        ? `SELECT so.id,so.row_version,
            (${CONFIRMATION_REQUIRED_SQL} AND ${CLIENT_CONFIRMED_AT_SQL} IS NULL) AS unconfirmed FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id
          WHERE so.status='AWAITING_SELLER' AND ${EFFECTIVE_DEADLINE_SQL}<=clock_timestamp()
            AND o.payment_state='CASH_ON_DELIVERY' ORDER BY so.acceptance_deadline,so.id LIMIT 100`
        : policy.environment === 'pilot'
          ? `SELECT so.id,so.row_version,
            (${CONFIRMATION_REQUIRED_SQL} AND ${CLIENT_CONFIRMED_AT_SQL} IS NULL) AS unconfirmed FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id
          WHERE so.status='AWAITING_SELLER' AND ${EFFECTIVE_DEADLINE_SQL}<=clock_timestamp()
            AND o.payment_state='NOT_APPLICABLE_TEST' ORDER BY so.acceptance_deadline,so.id LIMIT 100`
          : `SELECT so.id,so.row_version,
            (${CONFIRMATION_REQUIRED_SQL} AND ${CLIENT_CONFIRMED_AT_SQL} IS NULL) AS unconfirmed FROM commerce.seller_orders so JOIN commerce.orders o ON o.id=so.order_id
          WHERE so.status='AWAITING_SELLER' AND ${EFFECTIVE_DEADLINE_SQL}<=clock_timestamp() AND o.customer_id=$1
            AND o.payment_state='NOT_APPLICABLE_TEST' ORDER BY so.acceptance_deadline,so.id LIMIT 100`,
      policy.environment === 'local' || policy.environment === 'test' ? [policy.customerId] : [],
    );
    let count = 0;
    for (const row of due.rows) {
      try {
        await this.closeSellerOrder({
          sellerOrderId: row.id,
          expectedVersion: row.row_version,
          // Nobody confirmed within 48 h: closed as « non confirmée » (2026-12-12).
          reason: row.unconfirmed ? 'NOT_CONFIRMED' : 'DEADLINE_EXPIRED',
          actor: { type: 'service', id: '70000000-0000-4000-8000-000000000090' },
          correlationId: randomUUID(),
        });
        count++;
      } catch (error) {
        if (!(error instanceof OrderWriteError && error.code === 'ORDER_STATE_CONFLICT'))
          throw error;
      }
    }
    return count;
  }
}
