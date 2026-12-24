import { createHash, randomUUID } from 'node:crypto';

import {
  AdminEditProductInputSchema,
  type AdminEditProductInput,
  CatalogCategoryListSchema,
  CatalogProductListSchema,
  CatalogCategorySchema,
  CatalogEntrySchema,
  SubmitProductInputSchema,
  ReviewProductInputSchema,
  ProductSubmissionSchema,
  ProductSubmissionChangedV1PayloadSchema,
  type SubmitProductInput,
  type ReviewProductInput,
  type ProductSubmission,
  CatalogProductSchema,
  CatalogSellerSchema,
  CatalogSlugSchema,
  CorrelationIdSchema,
  CreateOfferInputSchema,
  EventEnvelopeSchema,
  ListProductsInputSchema,
  SellerOfferSchema,
  RejectOfferInputSchema,
  UpdateOfferInputSchema,
  OfferVisibilityInputSchema,
  type OfferVisibilityInput,
  UuidSchema,
  promotionMaxPrice,
  promotionReferencePrice,
  type CatalogProduct,
  type CatalogCategoryList,
  type CatalogProductList,
  type CatalogSeller,
  type CreateOfferInput,
  type ListProductsInput,
  type SellerOffer,
  type UpdateOfferInput,
} from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';

export type CatalogWriteErrorCode =
  | 'SELLER_NOT_APPROVED'
  | 'PRODUCT_NOT_AVAILABLE'
  | 'OFFER_NOT_FOUND'
  | 'OFFER_NOT_PENDING'
  | 'OFFER_STATE_CONFLICT'
  | 'PRODUCT_STATE_CONFLICT'
  | 'OFFER_ALREADY_EXISTS'
  | 'OFFER_INVALID'
  /** An offer on a product with options must name one of its options. */
  | 'VARIANT_REQUIRED'
  /** Free plan: the shop already has as many offers as the plan allows. */
  | 'PLAN_LIMIT'
  /** Approval needs the team's texts: the description asked for, or the language left out. */
  | 'PRODUCT_TEXTS_REQUIRED'
  /** A new or changed promotion must be at least 5 % below the reference price. */
  | 'PROMOTION_CUT_TOO_SMALL'
  /** Options cannot be added to a product already sold without them (stock has no size). */
  | 'VARIANTS_LOCKED'
  /** A new product is approved only with at least one photo from its proposal. */
  | 'PHOTO_REQUIRED';

export class CatalogWriteError extends Error {
  public constructor(public readonly code: CatalogWriteErrorCode) {
    super(code);
    this.name = 'CatalogWriteError';
  }
}

export interface CatalogWriteContext {
  readonly actorUserId: string;
  readonly correlationId: string;
  /** Staff acting on a seller's offer from Admin (recorded as staff, not as the seller). */
  readonly staff?: boolean;
}

/** A promotion counts from its start until (excluding) its end, in database time. */
export const PROMO_ACTIVE = (alias: string) =>
  `(${alias}.sells_unit AND ${alias}.promo_price_minor IS NOT NULL AND now() >= ${alias}.promo_starts_at AND now() < ${alias}.promo_ends_at)`;
const STARTING_PRICE = (alias: string) => {
  const minimum = (available: boolean) => `LEAST(
    CASE WHEN ${alias}.sells_unit ${available ? `AND ${alias}.available_quantity > 0` : ''}
      THEN CASE WHEN ${PROMO_ACTIVE(alias)} THEN ${alias}.promo_price_minor ELSE ${alias}.price_minor END END,
    (SELECT min((pk->>'priceMinor')::bigint) FROM jsonb_array_elements(${alias}.packs) pk
      ${available ? `WHERE (pk->>'size')::int <= ${alias}.available_quantity` : ''}))`;
  return `COALESCE(${minimum(true)}, ${minimum(false)})`;
};
/** The price before a raise in the last 30 days (migration 000127), else NULL. */
const RAISED = (alias: string) =>
  `CASE WHEN ${alias}.price_raised_at > now() - interval '30 days' THEN ${alias}.price_before_raise_minor END`;
const utcIso = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * When staff checked the seller's register document and NIF (migration 000056), only while the
 * declared identity still matches what was checked; null otherwise.
 */
const VERIFIED_AT = (seller: string) => `(SELECT ${utcIso('lv.verified_at')}
  FROM sellers.legal_verifications lv
  WHERE lv.seller_id = ${seller}.id AND lv.legal_name = ${seller}.legal_name
    AND lv.register_kind = ${seller}.register_kind AND lv.register_number = ${seller}.register_number
    AND lv.tax_id = ${seller}.tax_id)`;

/** One of the product's live offers (as listed in the shop) meets a filter (owner, 2026-12-20). */
const LIVE_OFFER = (condition: string) => `EXISTS (SELECT 1 FROM offers.offers fo
  JOIN sellers.sellers fs ON fs.id = fo.seller_id
  WHERE fo.product_id = p.id AND fo.status = 'APPROVED' AND fs.status = 'APPROVED'
    AND (fs.holiday_until IS NULL OR fs.holiday_until <= now()) AND NOT fs.billing_paused
    AND ($3::text IS NULL OR fs.slug = $3) AND ${condition})`;

const PRODUCT_JSON = `jsonb_build_object(
  'id', p.id, 'slug', p.slug,
  'title', jsonb_strip_nulls(jsonb_build_object('fr', p.title_fr, 'ar', p.title_ar, 'en', p.title_en)),
  'description', jsonb_strip_nulls(jsonb_build_object('fr', p.description_fr, 'ar', p.description_ar, 'en', p.description_en)),
  'category', jsonb_build_object('slug', c.slug, 'title', jsonb_strip_nulls(jsonb_build_object('fr', c.title_fr, 'ar', c.title_ar, 'en', c.title_en))),
  'imageUrl', p.image_url, 'offers', public_offers.items
) AS product`;

/**
 * Search match on normalised text (migration 000038): accents, case and Arabic spelling
 * variants (hamza/alef forms, ya, ta marbuta, diacritics, tatweel) are ignored on both sides.
 */
const MATCHES = (column: string) => `catalog.search_text(${column}) LIKE catalog.search_text($1)`;

// The seller filter restricts the included offers as well as the product result.
/**
 * A public offer of the product whose seller delivers to the commune, resolved as at checkout:
 * the seller's own rate for the commune decides unless it inherits the wilaya rate.
 */
/** The shop of offer alias `o` (seller alias `s`) is open and delivers to the commune. */
const DELIVERS = (o: string, s: string, commune: string) => `
  ${o}.status = 'APPROVED' AND ${s}.status = 'APPROVED'
    AND (${s}.holiday_until IS NULL OR ${s}.holiday_until <= now()) AND NOT ${s}.billing_paused
    AND (
      EXISTS (SELECT 1 FROM sellers.delivery_rates r
              WHERE r.seller_id = ${o}.seller_id AND r.commune_id = ${commune}
                AND NOT r.use_wilaya_rate AND r.enabled)
      OR (EXISTS (SELECT 1 FROM sellers.delivery_rates r
                  WHERE r.seller_id = ${o}.seller_id AND r.commune_id = ${commune}
                    AND r.use_wilaya_rate)
          AND EXISTS (SELECT 1 FROM sellers.wilaya_delivery_rates w
                      JOIN locations.communes lc ON lc.wilaya_id = w.wilaya_id
                      WHERE lc.id = ${commune} AND w.seller_id = ${o}.seller_id AND w.enabled)))`;
const DELIVERS_TO = (product: string, commune: string) => `
  SELECT 1 FROM offers.offers dto JOIN sellers.sellers dts ON dts.id = dto.seller_id
  WHERE dto.product_id = ${product} AND ${DELIVERS('dto', 'dts', commune)}`;
/**
 * « Près de chez vous » (owner, 2026-12-19), for a commune: FREE_SHIPPING, a shop delivering
 * there whose free shipping covers the commune's wilaya from this one item's price; LOCAL_SHOPS,
 * a shop delivering there whose pickup commune is in the same wilaya.
 */
const NEAR = (product: string, commune: string, near: string) => `
  SELECT 1 FROM offers.offers nro JOIN sellers.sellers nrs ON nrs.id = nro.seller_id
  JOIN locations.communes home ON home.id = ${commune}
  WHERE nro.product_id = ${product} AND nro.available_quantity > 0
    AND ${DELIVERS('nro', 'nrs', commune)}
    AND CASE ${near}
      WHEN 'FREE_SHIPPING' THEN EXISTS (SELECT 1 FROM sellers.free_shipping fs
        WHERE fs.seller_id = nro.seller_id AND fs.enabled
          AND sellers.free_shipping_covers(fs.wilaya_ids, fs.commune_ids, home.wilaya_id, home.id)
          AND fs.min_subtotal_minor <= ${STARTING_PRICE('nro')})
      WHEN 'LOCAL_SHOPS' THEN EXISTS (SELECT 1 FROM locations.communes pc
        WHERE pc.id = nrs.pickup_commune_id AND pc.wilaya_id = home.wilaya_id)
      ELSE false END`;

/** Public products with their offers: lists carry the best 50, the product page all of them. */
const publicProducts = (offerLimit = 50, similarParameter?: string) => `
  FROM catalog.products p
  JOIN catalog.categories c ON c.id = p.category_id
  JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
      'id', o.id, 'seller', jsonb_strip_nulls(jsonb_build_object('id', o.seller_id, 'slug', o.seller_slug,
        'name', o.seller_name, 'verifiedAt', o.seller_verified_at, 'whatsapp', o.seller_whatsapp,
        'logoUrl', o.seller_logo)),
      'priceMinor', o.effective_price, 'currency', o.currency,
      'availableQuantity', o.available_quantity, 'handlingDays', o.handling_days,
      'deliveryFeeMinor', o.delivery_fee_minor,
      'preorder', CASE WHEN o.preorder THEN jsonb_build_object('minDays', o.preorder_min_days, 'maxDays', o.preorder_max_days, 'origin', o.preorder_origin)
      || CASE WHEN o.preorder_deposit_percent IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('depositPercent', o.preorder_deposit_percent) END ELSE NULL END,
      -- The struck price is the lower of the price and the price before a raise in the last
      -- 30 days (owner, 2026-12-23); the price after the promotion is then given apart.
      'regularPriceMinor', CASE WHEN o.promo_active THEN LEAST(o.price_minor, ${RAISED('o')}) END,
      'promotionEndsAt', CASE WHEN o.promo_active THEN ${utcIso('o.promo_ends_at')} END,
      'variantId', o.variant_id, 'variantLabel', o.variant_label,
      -- Packs (owner, 2026-12-21), smallest first.
      'packs', CASE WHEN jsonb_array_length(o.packs) > 0 THEN (SELECT jsonb_agg(pk ORDER BY (pk->>'size')::int)
        FROM jsonb_array_elements(o.packs) pk) END,
      'sellsUnit', CASE WHEN NOT o.sells_unit THEN false END,
      -- The shop's best automatic discount, shown on its products (owner, 2026-12-11).
      'autoDiscount', (SELECT jsonb_build_object('percentOff', ac.percent_off,
          'minSubtotalMinor', ac.min_subtotal_minor,
          'endsAt', CASE WHEN ac.ends_at IS NULL THEN NULL ELSE ${utcIso('ac.ends_at')} END)
        FROM sellers.coupons ac
        WHERE ac.seller_id = o.seller_id AND ac.automatic AND ac.active
          AND (ac.ends_at IS NULL OR ac.ends_at > clock_timestamp())
          AND (ac.max_uses IS NULL OR ac.used_count < ac.max_uses)
        ORDER BY ac.percent_off DESC, ac.min_subtotal_minor LIMIT 1),
      -- The shop's free shipping, shown on its products (owner, 2026-12-12).
      'freeShipping', (SELECT jsonb_build_object('minSubtotalMinor', fs.min_subtotal_minor, 'modes', fs.modes,
          'someWilayas', cardinality(fs.wilaya_ids) + cardinality(fs.commune_ids) > 0)
        FROM sellers.free_shipping fs WHERE fs.seller_id = o.seller_id AND fs.enabled)
    -- Only when it differs (owner, 2026-12-23): sites built before it never see the key.
    ) || CASE WHEN o.promo_active AND ${RAISED('o')} < o.price_minor
      THEN jsonb_build_object('priceAfterPromotionMinor', o.price_minor) ELSE '{}'::jsonb END
    ORDER BY o.starting_price, o.id) AS items,
      COALESCE(min(o.starting_price) FILTER (WHERE o.available_quantity >= o.minimum_size),
        min(o.starting_price)) AS best_price,
      min(o.handling_days) AS fastest_days,
      bool_or(o.available_quantity >= o.minimum_size) AS in_stock,
      -- A flash sale (owner, 2026-12-18): a running promotion in stock ending within 48 hours.
      min(o.promo_ends_at) FILTER (WHERE o.promo_active AND o.available_quantity > 0
        AND o.promo_ends_at <= now() + interval '48 hours') AS flash_ends
    FROM (
      SELECT offer.*, s.slug AS seller_slug, s.name AS seller_name, pv.label AS variant_label,
        s.whatsapp_phone AS seller_whatsapp,
        s.logo_url AS seller_logo,
        ${VERIFIED_AT('s')} AS seller_verified_at,
        ${PROMO_ACTIVE('offer')} AS promo_active,
        CASE WHEN ${PROMO_ACTIVE('offer')} THEN offer.promo_price_minor ELSE offer.price_minor END
          AS effective_price,
        ${STARTING_PRICE('offer')} AS starting_price,
        CASE WHEN offer.sells_unit THEN 1 ELSE
          (SELECT min((pk->>'size')::int) FROM jsonb_array_elements(offer.packs) pk) END AS minimum_size
      FROM offers.offers offer
      JOIN sellers.sellers s ON s.id = offer.seller_id
      JOIN catalog.product_variants pv ON pv.id = offer.variant_id
      WHERE offer.product_id = p.id AND offer.status = 'APPROVED' AND s.status = 'APPROVED'
        -- A seller on holiday (migration 000039) is hidden until it ends.
        AND (s.holiday_until IS NULL OR s.holiday_until <= now()) AND NOT s.billing_paused
        AND ($3::text IS NULL OR s.slug = $3)
      ORDER BY starting_price, offer.id LIMIT ${offerLimit}
    ) o
  ) public_offers ON public_offers.items IS NOT NULL
  WHERE p.status = 'ACTIVE' AND p.moderation_status = 'APPROVED'
    AND c.status = 'ACTIVE' AND c.moderation_status = 'APPROVED' AND c.restriction_class = 'STANDARD'
    AND ($1::text IS NULL OR p.slug ILIKE $1
      OR ${MATCHES('p.title_fr')} OR ${MATCHES('p.title_ar')} OR ${MATCHES('p.title_en')}
      OR ${MATCHES('p.description_fr')} OR ${MATCHES('p.description_ar')} OR ${MATCHES('p.description_en')}
      OR ${MATCHES('c.title_fr')} OR ${MATCHES('c.title_ar')} OR ${MATCHES('c.title_en')}
      ${
        similarParameter
          ? `OR EXISTS (SELECT 1 FROM unnest(${similarParameter}::text[]) pattern
        WHERE catalog.search_text(p.title_fr) LIKE catalog.search_text(pattern)
           OR catalog.search_text(p.title_ar) LIKE catalog.search_text(pattern)
           OR catalog.search_text(p.title_en) LIKE catalog.search_text(pattern))`
          : ''
      })
    AND ($2::text IS NULL OR c.slug = $2)
`;

const OFFER_COLUMNS = `id, seller_id AS "sellerId", product_id AS "productId",
  variant_id AS "variantId",
  (SELECT v.label FROM catalog.product_variants v WHERE v.id = variant_id) AS "variantLabel",
  price_minor AS "priceMinor", currency, available_quantity AS "availableQuantity",
  handling_days AS "handlingDays", delivery_fee_minor AS "deliveryFeeMinor", status,
  row_version AS "rowVersion", rejection_reason AS "rejectionReason",
  CASE WHEN promo_price_minor IS NULL THEN NULL ELSE jsonb_build_object('priceMinor', promo_price_minor,
    'startsAt', ${utcIso('promo_starts_at')}, 'endsAt', ${utcIso('promo_ends_at')}) END AS promotion,
  CASE WHEN preorder THEN jsonb_build_object('minDays', preorder_min_days, 'maxDays', preorder_max_days, 'origin', preorder_origin)
      || CASE WHEN preorder_deposit_percent IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('depositPercent', preorder_deposit_percent) END ELSE NULL END AS preorder,
  (SELECT COALESCE(jsonb_agg(pk ORDER BY (pk->>'size')::int), '[]'::jsonb)
    FROM jsonb_array_elements(packs) pk) AS packs, sells_unit AS "sellsUnit",
  LEAST(price_minor, COALESCE(CASE WHEN price_raised_at > now() - interval '30 days'
    THEN price_before_raise_minor END, price_minor)) AS "promotionReferenceMinor"`;

/** Column values for a promotion (all null without one); it must stay below the price. */
const promotionColumns = (
  priceMinor: number,
  promotion: { priceMinor: number; startsAt: string; endsAt: string } | null | undefined,
  /** Set when the promotion is new or changed: the price it is measured from (owner, 2026-12-23). */
  referenceMinor?: number,
) => {
  if (!promotion) return [null, null, null];
  if (promotion.priceMinor >= priceMinor) throw new CatalogWriteError('OFFER_INVALID');
  if (referenceMinor !== undefined && promotion.priceMinor > promotionMaxPrice(referenceMinor))
    throw new CatalogWriteError('PROMOTION_CUT_TOO_SMALL');
  return [promotion.priceMinor, promotion.startsAt, promotion.endsAt];
};

/** Column values for an offer's pre-order terms (all null when the item is in stock). */
const preorderColumns = (
  preorder: { minDays: number; maxDays: number; origin: string | null } | null | undefined,
) =>
  preorder
    ? [true, preorder.minDays, preorder.maxDays, preorder.origin]
    : [false, null, null, null];

/** An offer's packs (sorted) and whether it sells single pieces; it must sell something. */
const packColumns = (
  packs: readonly { size: number; priceMinor: number }[],
  sellsUnit: boolean,
): [string, boolean] => {
  if (!sellsUnit && packs.length === 0) throw new CatalogWriteError('OFFER_INVALID');
  const sorted = [...packs].sort((a, b) => a.size - b.size);
  return [JSON.stringify(sorted.map(({ size, priceMinor }) => ({ size, priceMinor }))), sellsUnit];
};

/** Public URL of a stored photo row (aliased `pm`). */
const MEDIA_URL = `'/media/' || pm.id || '.' || CASE pm.content_type
  WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' ELSE 'jpg' END`;
/** A product's live extra photos, oldest first, built by `item` (product id expression). */
const galleryOf = (productId: string, item: string) => `COALESCE((
  SELECT jsonb_agg(${item} ORDER BY pm.created_at, pm.id) FROM catalog.product_media pm
  WHERE pm.product_id = ${productId} AND pm.in_gallery), '[]'::jsonb)`;

/** A proposal's own photos (not yet approved), cover first; `{}` when it has none. */
const proposalPhotos = (alias: string) => `CASE WHEN ${alias}.status <> 'APPROVED' AND EXISTS (
  SELECT 1 FROM catalog.submission_photos sp WHERE sp.submission_id = ${alias}.id)
  THEN jsonb_build_object('proposalPhotos', (SELECT jsonb_agg(jsonb_build_object('id', sp.id,
    'url', '/media/' || sp.id || '.' || CASE sp.content_type WHEN 'image/png' THEN 'png'
      WHEN 'image/webp' THEN 'webp' ELSE 'jpg' END) ORDER BY sp.created_at, sp.id)
    FROM catalog.submission_photos sp WHERE sp.submission_id = ${alias}.id))
  ELSE '{}'::jsonb END`;
/** A product's options in the seller's order, or null when it has none. */
const variantsOf = (productId: string) => `(
  SELECT jsonb_agg(jsonb_build_object('id', v.id, 'label', v.label) ORDER BY v.position, v.id)
  FROM catalog.product_variants v WHERE v.product_id = ${productId} AND v.label IS NOT NULL)`;
/** `{ variants }` for a submission with options, else an empty object (field left out). */
const submittedVariants = (alias: string) =>
  `CASE WHEN ${alias}.variant_kind IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('variants', jsonb_build_object('kind', ${alias}.variant_kind, 'labels', to_jsonb(${alias}.variant_labels))) END`;

const SUBMISSION_SELECT = `SELECT jsonb_build_object(
  'id', s.id, 'sellerId', s.seller_id,
  'category', jsonb_build_object('id', c.id, 'slug', c.slug, 'title', jsonb_strip_nulls(jsonb_build_object('fr', c.title_fr, 'ar', c.title_ar, 'en', c.title_en))),
  'title', jsonb_strip_nulls(jsonb_build_object('fr', s.title_fr, 'ar', s.title_ar, 'en', s.title_en)),
  'description', jsonb_strip_nulls(jsonb_build_object('fr', s.description_fr, 'ar', s.description_ar, 'en', s.description_en)),
  'status', s.status, 'rowVersion', s.row_version, 'productId', s.product_id,
  'initialOffer', s.initial_offer,
  'reviewReason', s.review_reason, 'revisionOfSubmissionId', s.revision_of_submission_id,
  'helpRequested', s.help_requested, 'missingLanguage', s.missing_language,
  'canRevise', s.status='APPROVED' AND NOT EXISTS (
    SELECT 1 FROM catalog.product_submissions next WHERE next.revision_of_submission_id=s.id
    AND next.status IN ('PENDING_REVIEW','APPROVED')),
  'imageUrl', (SELECT image_url FROM catalog.products WHERE id = s.product_id),
  'gallery', ${galleryOf('s.product_id', `jsonb_build_object('id', pm.id, 'url', ${MEDIA_URL})`)},
  'specs', s.specs,
  'previous', CASE WHEN previous.id IS NULL THEN NULL ELSE jsonb_build_object(
    'title', jsonb_strip_nulls(jsonb_build_object('fr',previous.title_fr,'ar',previous.title_ar,'en',previous.title_en)),
    'description', jsonb_strip_nulls(jsonb_build_object('fr',previous.description_fr,'ar',previous.description_ar,'en',previous.description_en)),
    'specs', previous.specs) || ${submittedVariants('previous')} END
) || ${submittedVariants('s')} || ${proposalPhotos('s')} AS submission FROM catalog.product_submissions s JOIN catalog.categories c ON c.id=s.category_id
LEFT JOIN catalog.product_submissions previous ON previous.id=s.revision_of_submission_id`;

async function lockRevisionSource(
  client: PoolClient,
  sellerId: string,
  sourceId: string,
  categoryId: string,
) {
  const result = await client.query<{ id: string }>(
    `SELECT p.id FROM catalog.product_submissions source
    JOIN catalog.products p ON p.id=source.product_id
    WHERE source.id=$1 AND source.seller_id=$2 AND source.status='APPROVED'
      AND p.category_id=$3
      AND p.status='ACTIVE' AND p.moderation_status='APPROVED'
      AND NOT EXISTS (SELECT 1 FROM catalog.product_submissions next
        WHERE next.revision_of_submission_id=source.id AND next.status='APPROVED')
    FOR UPDATE OF p`,
    [sourceId, sellerId, categoryId],
  );
  if (!result.rows[0]) throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
  return result.rows[0].id;
}

async function submissionById(client: PoolClient, id: string): Promise<ProductSubmission> {
  const result = await client.query<{ submission: unknown }>(`${SUBMISSION_SELECT} WHERE s.id=$1`, [
    id,
  ]);
  return ProductSubmissionSchema.parse(result.rows[0]?.submission);
}

async function recordSubmission(
  client: PoolClient,
  submission: ProductSubmission,
  context: CatalogWriteContext,
  staff: boolean,
): Promise<void> {
  const actorType = staff ? 'staff' : 'seller_user';
  const time = await client.query<{ occurredAt: Date }>('SELECT clock_timestamp() AS "occurredAt"');
  const payload = ProductSubmissionChangedV1PayloadSchema.parse({
    id: submission.id,
    sellerId: submission.sellerId,
    status: submission.status,
    productId: submission.productId,
  });
  const event = EventEnvelopeSchema.parse({
    eventId: randomUUID(),
    eventType: 'product_submission.changed',
    eventVersion: 1,
    occurredAt: time.rows[0]?.occurredAt.toISOString(),
    producer: 'atlas-api',
    aggregateType: 'product_submission',
    aggregateId: submission.id,
    aggregateVersion: submission.rowVersion,
    correlationId: context.correlationId,
    causationId: null,
    actor: { type: actorType, id: context.actorUserId },
    data: payload,
  });
  await client.query(
    `INSERT INTO platform.audit_events
    (occurred_at,actor_type,actor_id,scope_snapshot,action,outcome,entity_type,entity_id,entity_version,correlation_id,after_data)
    VALUES ($1,$2,$3,$4,'product_submission.changed','SUCCEEDED','product_submission',$5,$6,$7,$8)`,
    [
      event.occurredAt,
      actorType,
      context.actorUserId,
      JSON.stringify(staff ? { type: 'GLOBAL' } : { type: 'SELLER', id: submission.sellerId }),
      submission.id,
      submission.rowVersion,
      context.correlationId,
      JSON.stringify(payload),
    ],
  );
  await client.query(
    `INSERT INTO platform.outbox_events
    (event_id,event_type,event_version,producer,aggregate_type,aggregate_id,aggregate_version,payload,actor_type,actor_id,correlation_id,occurred_at)
    VALUES ($1,'product_submission.changed',1,'atlas-api','product_submission',$2,$3,$4,$5,$6,$7,$8)`,
    [
      event.eventId,
      submission.id,
      submission.rowVersion,
      JSON.stringify(payload),
      actorType,
      context.actorUserId,
      context.correlationId,
      event.occurredAt,
    ],
  );
}

export function escapeCatalogSearch(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Bounded, single-term typo fallback. Never interprets user-provided SQL wildcards. */
export function similarTitlePatterns(query: string | undefined): string[] {
  const word = query?.normalize('NFKC').replace(/\p{M}/gu, '').toLowerCase() ?? '';
  if (!/^[\p{L}][\p{L}\p{N}]{3,23}$/u.test(word)) return [];
  const patterns = new Set<string>();
  for (let i = 0; i < word.length; i += 1) {
    patterns.add(`%${word.slice(0, i)}${word.slice(i + 1)}%`); // Extra letter.
    patterns.add(`%${word.slice(0, i)}_${word.slice(i + 1)}%`); // Wrong letter.
    patterns.add(`%${word.slice(0, i)}_${word.slice(i)}%`); // Missing letter.
    if (i + 1 < word.length)
      patterns.add(`%${word.slice(0, i)}${word[i + 1]}${word[i]}${word.slice(i + 2)}%`);
  }
  patterns.add(`%${word}_%`);
  return [...patterns];
}

async function transaction<T>(
  pool: Pool,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await operation(client);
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
 * A product of the shop $1: one it proposed, one it already sells, or (demo data only) the demo
 * catalogue for a demo shop. A shop adds offers to its own products only.
 */
const SELLER_PRODUCT = `(EXISTS (SELECT 1 FROM catalog.product_submissions ps
    WHERE ps.product_id = p.id AND ps.seller_id = $1)
  OR EXISTS (SELECT 1 FROM offers.offers so WHERE so.product_id = p.id AND so.seller_id = $1)
  OR (p.is_synthetic AND EXISTS (SELECT 1 FROM sellers.sellers ss
    WHERE ss.id = $1 AND ss.is_synthetic)))`;

/** Whether staff switched on automatic approval, for everyone or for this seller. */
async function autoApproves(client: PoolClient, sellerId: string): Promise<boolean> {
  const result = await client.query<{ auto: boolean }>(
    `SELECT COALESCE((SELECT auto_approve FROM catalog.moderation_settings WHERE singleton), false)
       OR s.auto_approve AS auto
     FROM sellers.sellers s WHERE s.id = $1`,
    [sellerId],
  );
  return result.rows[0]?.auto === true;
}

async function lockSeller(client: PoolClient, sellerId: string): Promise<void> {
  const result = await client.query<{ status: string }>(
    'SELECT status FROM sellers.sellers WHERE id = $1 FOR UPDATE',
    [sellerId],
  );
  if (result.rows[0]?.status !== 'APPROVED') {
    throw new CatalogWriteError('SELLER_NOT_APPROVED');
  }
}

/**
 * Locks an available product and returns the variant an offer sells: the named option, or the
 * single default variant of a product without options (never an implied first option).
 */
async function lockProduct(
  client: PoolClient,
  productId: string,
  variantId: string | null = null,
): Promise<string> {
  const result = await client.query<{ variantId: string; labelled: boolean }>(
    `
    SELECT v.id AS "variantId", v.label IS NOT NULL AS labelled FROM catalog.products p
    JOIN catalog.categories c ON c.id = p.category_id
    JOIN catalog.product_variants v ON v.product_id = p.id
      AND (v.id = $2::uuid OR ($2::uuid IS NULL AND v.is_default))
    WHERE p.id = $1 AND p.status = 'ACTIVE' AND p.moderation_status = 'APPROVED'
      AND c.status = 'ACTIVE' AND c.moderation_status = 'APPROVED' AND c.restriction_class = 'STANDARD'
    FOR SHARE OF c, p, v
  `,
    [productId, variantId],
  );
  const row = result.rows[0];
  if (row === undefined)
    throw new CatalogWriteError(variantId === null ? 'PRODUCT_NOT_AVAILABLE' : 'VARIANT_REQUIRED');
  if (variantId === null && row.labelled) throw new CatalogWriteError('VARIANT_REQUIRED');
  return UuidSchema.parse(row.variantId);
}

/**
 * Applies approved options to a product: values are added in the seller's order and never
 * removed or renamed (offers and orders refer to them). A product sold without options keeps
 * them off. Returns nothing; throws VARIANTS_LOCKED in that case.
 */
async function applyVariants(
  client: PoolClient,
  productId: string,
  variants: { kind: string; labels: readonly string[] } | null | undefined,
): Promise<void> {
  if (!variants || variants.labels.length === 0) return;
  const existing = await client.query<{ id: string; label: string | null; position: number }>(
    'SELECT id, label, position FROM catalog.product_variants WHERE product_id=$1 ORDER BY position, id FOR UPDATE',
    [productId],
  );
  const labelled = existing.rows.filter((row) => row.label !== null);
  let next = labelled.length === 0 ? 0 : Math.max(...labelled.map((row) => row.position)) + 1;
  const known = new Set(labelled.map((row) => (row.label ?? '').toLowerCase()));
  const added = variants.labels.filter((label) => !known.has(label.toLowerCase()));
  if (labelled.length + added.length > 30) throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
  if (labelled.length === 0) {
    // First options: the plain default variant becomes the first option, unless already sold.
    const plain = existing.rows.find((row) => row.label === null);
    if (plain) {
      const sold = await client.query('SELECT 1 FROM offers.offers WHERE variant_id=$1 LIMIT 1', [
        plain.id,
      ]);
      if (sold.rows[0]) throw new CatalogWriteError('VARIANTS_LOCKED');
      const first = added.shift();
      await client.query('UPDATE catalog.product_variants SET label=$2, position=0 WHERE id=$1', [
        plain.id,
        first,
      ]);
      next = 1;
    }
  }
  for (const label of added) {
    await client.query(
      'INSERT INTO catalog.product_variants (product_id, sku, is_default, label, position) VALUES ($1,$2,false,$3,$4)',
      [productId, `ATLAS-${productId}-${next}`, label, next],
    );
    next += 1;
  }
  await client.query('UPDATE catalog.products SET variant_kind=$2 WHERE id=$1', [
    productId,
    variants.kind,
  ]);
}

async function recordMutation(
  client: PoolClient,
  offer: SellerOffer,
  variantId: string,
  context: CatalogWriteContext,
  action: 'offer.created' | 'offer.activated' | 'offer.updated' | 'offer.rejected',
  /** Activated by the seller's own change while automatic approval applies. */
  automatic = false,
): Promise<void> {
  const actorType =
    context.staff === true ||
    (!automatic && (action === 'offer.activated' || action === 'offer.rejected'))
      ? 'staff'
      : 'seller_user';
  const time = await client.query<{ occurredAt: Date }>('SELECT clock_timestamp() AS "occurredAt"');
  const occurredAt = time.rows[0]?.occurredAt.toISOString();
  const envelope = EventEnvelopeSchema.parse({
    eventId: randomUUID(),
    eventType: action,
    eventVersion: 1,
    occurredAt,
    producer: 'atlas-api',
    aggregateType: 'offer',
    aggregateId: offer.id,
    aggregateVersion: offer.rowVersion,
    correlationId: context.correlationId,
    causationId: null,
    actor: { type: actorType, id: context.actorUserId },
    data:
      action === 'offer.rejected'
        ? { offerId: offer.id, sellerId: offer.sellerId, reason: offer.rejectionReason ?? '' }
        : action === 'offer.updated'
          ? {
              offerId: offer.id,
              sellerId: offer.sellerId,
              priceMinor: offer.priceMinor,
              availableQuantity: offer.availableQuantity,
              handlingDays: offer.handlingDays,
            }
          : action === 'offer.created'
            ? {
                offerId: offer.id,
                sellerId: offer.sellerId,
                productId: offer.productId,
                variantId,
                fulfillmentMethod: 'SELLER_FULFILLED',
              }
            : {
                offerId: offer.id,
                sellerId: offer.sellerId,
                variantId,
                price: { amountMinor: offer.priceMinor, currency: offer.currency },
                fulfillmentMethod: 'SELLER_FULFILLED',
                activatedAt: occurredAt,
              },
  });
  await client.query(
    `
    INSERT INTO platform.audit_events (
      occurred_at, actor_type, actor_id, scope_snapshot, action, outcome,
      entity_type, entity_id, entity_version, correlation_id, after_data
    ) VALUES ($1, $2, $3, $4, $5, 'SUCCEEDED', 'offer', $6, $7, $8, $9)
  `,
    [
      envelope.occurredAt,
      actorType,
      context.actorUserId,
      JSON.stringify(
        actorType === 'seller_user' ? { type: 'SELLER', id: offer.sellerId } : { type: 'GLOBAL' },
      ),
      action,
      offer.id,
      offer.rowVersion,
      context.correlationId,
      JSON.stringify(offer),
    ],
  );
  await client.query(
    `
    INSERT INTO platform.outbox_events (
      event_id, event_type, event_version, producer, aggregate_type, aggregate_id,
      aggregate_version, payload, actor_type, actor_id, correlation_id, occurred_at
    ) VALUES ($1, $2, 1, 'atlas-api', 'offer', $3, $4, $5, $6, $7, $8, $9)
  `,
    [
      envelope.eventId,
      action,
      offer.id,
      offer.rowVersion,
      JSON.stringify(envelope.data),
      actorType,
      context.actorUserId,
      context.correlationId,
      envelope.occurredAt,
    ],
  );
}

/** Public read visibility is always derived from current seller, category, product and offer state. */
export class PostgresCatalogRepository {
  public constructor(private readonly pool: Pool) {}

  /**
   * Categories a seller can propose in: real shops see real categories only (an order never
   * mixes demo data with real data), demo fixtures their demo ones.
   */
  public async listProductCategories(sellerId: string) {
    const result = await this.pool.query(
      `SELECT id, slug, jsonb_strip_nulls(jsonb_build_object('fr',title_fr,'ar',title_ar,'en',title_en)) AS title
      FROM catalog.categories WHERE status='ACTIVE' AND moderation_status='APPROVED' AND restriction_class='STANDARD'
        AND is_synthetic = (SELECT is_synthetic FROM sellers.sellers WHERE id=$1)
      ORDER BY slug LIMIT 100`,
      [sellerId],
    );
    return CatalogCategorySchema.array().parse(result.rows);
  }

  /** The shop's own products (see SELLER_PRODUCT), to add offers to. */
  public async listSellerProducts(sellerId: string) {
    const result = await this.pool.query<{ product: unknown }>(
      `SELECT jsonb_strip_nulls(jsonb_build_object(
      'id',p.id,'slug',p.slug,'title',jsonb_strip_nulls(jsonb_build_object('fr',p.title_fr,'ar',p.title_ar,'en',p.title_en)),
      'description',jsonb_strip_nulls(jsonb_build_object('fr',p.description_fr,'ar',p.description_ar,'en',p.description_en)),
      'category',jsonb_build_object('slug',c.slug,'title',jsonb_build_object('fr',c.title_fr,'ar',c.title_ar)),
      'imageUrl',p.image_url,'variantKind',p.variant_kind,'variants',${variantsOf('p.id')})) AS product
      FROM catalog.products p JOIN catalog.categories c ON c.id=p.category_id
      WHERE p.status='ACTIVE' AND p.moderation_status='APPROVED' AND c.status='ACTIVE'
      AND c.moderation_status='APPROVED' AND c.restriction_class='STANDARD' AND ${SELLER_PRODUCT}
      ORDER BY p.created_at DESC,p.id LIMIT 1000`,
      [UuidSchema.parse(sellerId)],
    );
    return result.rows.map((row) => CatalogEntrySchema.parse(row.product));
  }

  /** Whether the product is published: approved, active, in an approved standard category. */
  public async isPublicProduct(productId: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM catalog.products p JOIN catalog.categories c ON c.id = p.category_id
       WHERE p.id = $1 AND p.status = 'ACTIVE' AND p.moderation_status = 'APPROVED'
         AND c.status = 'ACTIVE' AND c.moderation_status = 'APPROVED'
         AND c.restriction_class = 'STANDARD'`,
      [UuidSchema.parse(productId)],
    );
    return result.rowCount === 1;
  }

  /** Whether the product is one of the shop's own (see SELLER_PRODUCT). */
  public async sellsOrProposed(sellerId: string, productId: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM catalog.products p WHERE p.id = $2 AND ${SELLER_PRODUCT}`,
      [UuidSchema.parse(sellerId), UuidSchema.parse(productId)],
    );
    return result.rowCount === 1;
  }

  public async listOfferProducts() {
    const result = await this.pool.query<{
      product: unknown;
    }>(`SELECT jsonb_strip_nulls(jsonb_build_object(
      'id',p.id,'slug',p.slug,'title',jsonb_strip_nulls(jsonb_build_object('fr',p.title_fr,'ar',p.title_ar,'en',p.title_en)),
      'description',jsonb_strip_nulls(jsonb_build_object('fr',p.description_fr,'ar',p.description_ar,'en',p.description_en)),
      'category',jsonb_build_object('slug',c.slug,'title',jsonb_build_object('fr',c.title_fr,'ar',c.title_ar)),
      'imageUrl',p.image_url,'variantKind',p.variant_kind,'variants',${variantsOf('p.id')})) AS product
      FROM catalog.products p JOIN catalog.categories c ON c.id=p.category_id
      WHERE p.status='ACTIVE' AND p.moderation_status='APPROVED' AND c.status='ACTIVE'
      AND c.moderation_status='APPROVED' AND c.restriction_class='STANDARD'
      ORDER BY p.created_at DESC,p.id LIMIT 100`);
    return result.rows.map((row) => CatalogEntrySchema.parse(row.product));
  }

  public async listProductSubmissions(sellerId: string) {
    const result = await this.pool.query<{ submission: unknown }>(
      `${SUBMISSION_SELECT}
      WHERE s.seller_id=$1 AND s.removed_at IS NULL ORDER BY s.created_at DESC,s.id LIMIT 100`,
      [UuidSchema.parse(sellerId)],
    );
    return result.rows.map((row) => ProductSubmissionSchema.parse(row.submission));
  }

  public async listPendingProducts() {
    const result = await this.pool.query<{ submission: unknown }>(`${SUBMISSION_SELECT}
      WHERE s.status='PENDING_REVIEW' ORDER BY s.created_at,s.id LIMIT 100`);
    return result.rows.map((row) => ProductSubmissionSchema.parse(row.submission));
  }

  /** Staff history is separate from the pending-only queue used by automatic approval. */
  public async listReviewHistory(status?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED', page = 1) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
      throw new Error('Invalid review page');
    const result = await this.pool.query<{ submission: unknown }>(
      `${SUBMISSION_SELECT}
      WHERE ($1::text IS NULL OR s.status::text=$1)
      ORDER BY s.created_at ${status === 'PENDING_REVIEW' ? 'ASC' : 'DESC'},s.id LIMIT 100 OFFSET $2`,
      [status ?? null, (page - 1) * 100],
    );
    return result.rows.map((row) => ProductSubmissionSchema.parse(row.submission));
  }

  public async getReviewSubmission(id: string) {
    const result = await this.pool.query<{ submission: unknown }>(
      `${SUBMISSION_SELECT} WHERE s.id=$1`,
      [UuidSchema.parse(id)],
    );
    return result.rows[0] ? ProductSubmissionSchema.parse(result.rows[0].submission) : null;
  }

  public async getProductSubmission(sellerId: string, id: string) {
    const result = await this.pool.query<{ submission: unknown }>(
      `${SUBMISSION_SELECT} WHERE s.seller_id=$1 AND s.id=$2`,
      [UuidSchema.parse(sellerId), UuidSchema.parse(id)],
    );
    return result.rows[0] ? ProductSubmissionSchema.parse(result.rows[0].submission) : null;
  }

  public async submitProduct(
    sellerId: string,
    input: SubmitProductInput,
    context: CatalogWriteContext,
  ): Promise<ProductSubmission> {
    UuidSchema.parse(sellerId);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    const data = SubmitProductInputSchema.parse(input);
    if (data.revisionOfSubmissionId && data.initialOffer)
      throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
    const hash = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    return transaction(this.pool, async (client) => {
      await lockSeller(client, sellerId);
      const prior = await client.query<{ id: string; hash: string }>(
        'SELECT id,request_hash AS hash FROM catalog.product_submissions WHERE seller_id=$1 AND request_id=$2',
        [sellerId, data.requestId],
      );
      if (prior.rows[0]) {
        if (prior.rows[0].hash !== hash) throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
        return submissionById(client, prior.rows[0].id);
      }
      const count = await client.query<{ count: string }>(
        "SELECT count(*) FROM catalog.product_submissions WHERE seller_id=$1 AND status='PENDING_REVIEW'",
        [sellerId],
      );
      if (Number(count.rows[0]?.count) >= 100)
        throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
      // A change keeps the product where it is now: its first proposal may name a category the
      // product has since left (e.g. an old demo category). Any other category is refused below.
      const categoryId = data.revisionOfSubmissionId
        ? ((
            await client.query<{ id: string }>(
              `SELECT p.category_id AS id FROM catalog.product_submissions source
               JOIN catalog.products p ON p.id=source.product_id
               WHERE source.id=$1 AND source.seller_id=$2 AND $3 IN (source.category_id, p.category_id)`,
              [data.revisionOfSubmissionId, sellerId, data.categoryId],
            )
          ).rows[0]?.id ?? data.categoryId)
        : data.categoryId;
      const category = await client.query(
        `SELECT id FROM catalog.categories WHERE id=$1
        AND status='ACTIVE' AND moderation_status='APPROVED' AND restriction_class='STANDARD'
        AND is_synthetic = (SELECT is_synthetic FROM sellers.sellers WHERE id=$2) FOR SHARE`,
        [categoryId, sellerId],
      );
      if (!category.rows[0]) throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
      if (data.revisionOfSubmissionId) {
        const productId = await lockRevisionSource(
          client,
          sellerId,
          data.revisionOfSubmissionId,
          categoryId,
        );
        if (data.variants) {
          const sold = await client.query(
            `SELECT 1 FROM catalog.product_variants v WHERE v.product_id=$1
             AND NOT EXISTS (SELECT 1 FROM catalog.product_variants l WHERE l.product_id=$1 AND l.label IS NOT NULL)
             AND EXISTS (SELECT 1 FROM offers.offers o WHERE o.variant_id=v.id) LIMIT 1`,
            [productId],
          );
          if (sold.rows[0]) throw new CatalogWriteError('VARIANTS_LOCKED');
        }
        const pending = await client.query(
          `SELECT id FROM catalog.product_submissions WHERE revision_of_submission_id=$1 AND status='PENDING_REVIEW'`,
          [data.revisionOfSubmissionId],
        );
        if (pending.rows[0]) throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
      }
      // One language is enough (owner, 2026-12-11): the other holds the seller's own text
      // until the team adds it; « Aidez-moi » without a text keeps the name as a placeholder.
      const titleFr = data.title.fr ?? data.title.ar;
      const titleAr = data.title.ar ?? data.title.fr;
      if (!titleFr || !titleAr) throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
      const descriptionFr = data.description.fr ?? data.description.ar ?? titleFr;
      const descriptionAr = data.description.ar ?? data.description.fr ?? titleAr;
      const missing =
        !data.title.fr || (!data.description.fr && !data.helpRequested)
          ? 'fr'
          : !data.title.ar || (!data.description.ar && !data.helpRequested)
            ? 'ar'
            : null;
      const result = await client.query<{ id: string }>(
        `INSERT INTO catalog.product_submissions
        (seller_id,request_id,request_hash,category_id,title_fr,title_ar,description_fr,description_ar,revision_of_submission_id,specs,title_en,description_en,variant_kind,variant_labels,initial_offer,help_requested,missing_language)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15::jsonb,$16,$17) RETURNING id`,
        [
          sellerId,
          data.requestId,
          hash,
          categoryId,
          titleFr,
          titleAr,
          descriptionFr,
          descriptionAr,
          data.revisionOfSubmissionId ?? null,
          JSON.stringify(data.specs ?? []),
          data.title.en ?? null,
          data.description.en ?? null,
          data.variants?.kind ?? null,
          data.variants?.labels ?? [],
          data.initialOffer ? JSON.stringify(data.initialOffer) : null,
          data.helpRequested === true,
          missing,
        ],
      );
      const submission = await submissionById(client, UuidSchema.parse(result.rows[0]?.id));
      await recordSubmission(client, submission, context, false);
      return submission;
    });
  }

  /**
   * Staff edit a published product (owner, 2026-12-11): names, descriptions, category and
   * characteristics. The shop's latest approved version follows, so its next change starts
   * from what staff wrote. Recorded as staff, with the text before and after.
   */
  public async staffEditProduct(
    productId: string,
    input: AdminEditProductInput,
    context: CatalogWriteContext,
  ): Promise<{ productId: string; slug: string }> {
    UuidSchema.parse(productId);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    const data = AdminEditProductInputSchema.parse(input);
    return transaction(this.pool, async (client) => {
      const before = await client.query<{
        slug: string;
        title_fr: string;
        title_ar: string;
        title_en: string | null;
        description_fr: string;
        description_ar: string;
        description_en: string | null;
        category_id: string;
        specs: unknown;
      }>(
        `SELECT slug,title_fr,title_ar,title_en,description_fr,description_ar,description_en,
           category_id,specs FROM catalog.products WHERE id=$1 FOR UPDATE`,
        [productId],
      );
      const row = before.rows[0];
      if (!row) throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
      // A new category must be open to sellers; keeping the current one is always allowed.
      if (data.categoryId !== row.category_id) {
        const category = await client.query<{ ok: boolean }>(
          `SELECT status='ACTIVE' AND moderation_status='APPROVED' AND restriction_class='STANDARD' AS ok
           FROM catalog.categories WHERE id=$1 FOR SHARE`,
          [data.categoryId],
        );
        if (!category.rows[0]?.ok) throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
      }
      const values = [
        data.titleFr,
        data.titleAr,
        data.titleEn ?? null,
        data.descriptionFr,
        data.descriptionAr,
        data.descriptionEn ?? null,
        data.categoryId,
        JSON.stringify(data.specs),
      ];
      await client.query(
        `UPDATE catalog.products SET title_fr=$2,title_ar=$3,title_en=$4,description_fr=$5,
           description_ar=$6,description_en=$7,category_id=$8,specs=$9::jsonb WHERE id=$1`,
        [productId, ...values],
      );
      await client.query(
        `UPDATE catalog.product_submissions SET title_fr=$2,title_ar=$3,title_en=$4,
           description_fr=$5,description_ar=$6,description_en=$7,category_id=$8,specs=$9::jsonb,
           row_version=row_version+1
         WHERE id=(SELECT id FROM catalog.product_submissions
                   WHERE product_id=$1 AND status='APPROVED'
                   ORDER BY reviewed_at DESC NULLS LAST, created_at DESC LIMIT 1)`,
        [productId, ...values],
      );
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type,actor_id,scope_snapshot,action,outcome,entity_type,entity_id,
            correlation_id,before_data,after_data)
         VALUES ('staff',$1,'{"type":"GLOBAL"}'::jsonb,'product.edited_by_staff','SUCCEEDED',
           'product',$2,$3,$4,$5)`,
        [
          context.actorUserId,
          productId,
          context.correlationId,
          JSON.stringify({
            title: { fr: row.title_fr, ar: row.title_ar, en: row.title_en },
            description: { fr: row.description_fr, ar: row.description_ar, en: row.description_en },
            categoryId: row.category_id,
            specs: row.specs,
          }),
          JSON.stringify(data),
        ],
      );
      return { productId, slug: row.slug };
    });
  }

  public async reviewProduct(
    id: string,
    input: ReviewProductInput,
    context: CatalogWriteContext,
    /** Approved by the seller's own submission while automatic approval applies. */
    automatic = false,
  ): Promise<ProductSubmission> {
    UuidSchema.parse(id);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    const data = ReviewProductInputSchema.parse(input);
    return transaction(this.pool, async (client) => {
      const location = await client.query<{ sellerId: string; categoryId: string }>(
        'SELECT seller_id AS "sellerId",category_id AS "categoryId" FROM catalog.product_submissions WHERE id=$1',
        [id],
      );
      const located = location.rows[0];
      if (!located) throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
      // Seller -> category -> submission order also serializes submission and offer creation.
      if (data.decision === 'APPROVED') await lockSeller(client, located.sellerId);
      else
        await client.query('SELECT id FROM sellers.sellers WHERE id=$1 FOR UPDATE', [
          located.sellerId,
        ]);
      const category = await client.query<{
        status: string;
        moderation_status: string;
        restriction_class: string;
      }>(
        'SELECT status,moderation_status,restriction_class FROM catalog.categories WHERE id=$1 FOR SHARE',
        [located.categoryId],
      );
      if (
        data.decision === 'APPROVED' &&
        (category.rows[0]?.status !== 'ACTIVE' ||
          category.rows[0].moderation_status !== 'APPROVED' ||
          category.rows[0].restriction_class !== 'STANDARD')
      )
        throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
      await client.query('SELECT id FROM catalog.product_submissions WHERE id=$1 FOR UPDATE', [id]);
      let prior = await submissionById(client, id);
      const reason = data.decision === 'REJECTED' ? data.reason : null;
      if (
        prior.status === data.decision &&
        prior.rowVersion === data.expectedVersion + 1 &&
        prior.reviewReason === reason
      )
        return prior;
      if (prior.status !== 'PENDING_REVIEW' || prior.rowVersion !== data.expectedVersion)
        throw new CatalogWriteError('PRODUCT_STATE_CONFLICT');
      if (data.decision === 'APPROVED') {
        // The team writes what the seller asked for or left out (owner, 2026-12-11).
        const texts = data.texts ?? {};
        if (Object.keys(texts).length > 0)
          await client.query(
            `UPDATE catalog.product_submissions SET title_fr=COALESCE($2,title_fr),
               title_ar=COALESCE($3,title_ar),description_fr=COALESCE($4,description_fr),
               description_ar=COALESCE($5,description_ar) WHERE id=$1`,
            [
              id,
              texts.titleFr ?? null,
              texts.titleAr ?? null,
              texts.descriptionFr ?? null,
              texts.descriptionAr ?? null,
            ],
          );
        // Not approved before: the description asked for, and the language left out.
        if (prior.helpRequested && !(texts.descriptionFr && texts.descriptionAr))
          throw new CatalogWriteError('PRODUCT_TEXTS_REQUIRED');
        if (
          prior.missingLanguage === 'fr' &&
          !(texts.titleFr && (texts.descriptionFr || prior.helpRequested))
        )
          throw new CatalogWriteError('PRODUCT_TEXTS_REQUIRED');
        if (
          prior.missingLanguage === 'ar' &&
          !(texts.titleAr && (texts.descriptionAr || prior.helpRequested))
        )
          throw new CatalogWriteError('PRODUCT_TEXTS_REQUIRED');
        if (Object.keys(texts).length > 0) prior = await submissionById(client, id);
      }
      let productId: string | null = null;
      if (data.decision === 'APPROVED' && prior.revisionOfSubmissionId) {
        productId = await lockRevisionSource(
          client,
          located.sellerId,
          prior.revisionOfSubmissionId,
          located.categoryId,
        );
        await client.query(
          `UPDATE catalog.products SET title_fr=$2,title_ar=$3,description_fr=$4,description_ar=$5,specs=$6::jsonb,
            title_en=$7,description_en=$8 WHERE id=$1`,
          [
            productId,
            prior.title.fr,
            prior.title.ar,
            prior.description.fr,
            prior.description.ar,
            JSON.stringify(prior.specs ?? []),
            prior.title.en ?? null,
            prior.description.en ?? null,
          ],
        );
        await applyVariants(client, productId, prior.variants);
      } else if (data.decision === 'APPROVED') {
        const photo = await client.query(
          'SELECT 1 FROM catalog.submission_photos WHERE submission_id = $1 LIMIT 1',
          [id],
        );
        if (photo.rowCount === 0) throw new CatalogWriteError('PHOTO_REQUIRED');
        productId = randomUUID();
        await client.query(
          `INSERT INTO catalog.products (id,category_id,slug,title_fr,title_ar,description_fr,description_ar,image_url,status,moderation_status,specs,title_en,description_en)
          VALUES ($1,$2,$3,$4,$5,$6,$7,'/assets/product-placeholder.svg','ACTIVE','APPROVED',$8::jsonb,$9,$10)`,
          [
            productId,
            located.categoryId,
            `p-${productId}`,
            prior.title.fr,
            prior.title.ar,
            prior.description.fr,
            prior.description.ar,
            JSON.stringify(prior.specs ?? []),
            prior.title.en ?? null,
            prior.description.en ?? null,
          ],
        );
        await client.query(
          'INSERT INTO catalog.product_variants (product_id,sku,is_default) VALUES ($1,$2,true)',
          [productId, `ATLAS-${productId}`],
        );
        await applyVariants(client, productId, prior.variants);
        // The proposal's photos become the product's: the first is the cover, the rest the
        // gallery (same ids, so the stored files stay where they are).
        await client.query(
          `INSERT INTO catalog.product_media
             (id, product_id, seller_id, uploaded_by, content_type, byte_size, sha256, in_gallery)
           SELECT id, $2, seller_id, uploaded_by, content_type, byte_size, sha256,
             row_number() OVER (ORDER BY created_at, id) > 1
           FROM catalog.submission_photos WHERE submission_id = $1`,
          [id, productId],
        );
        await client.query(
          `UPDATE catalog.products p SET image_url = '/media/' || sp.id || '.' ||
             CASE sp.content_type WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp'
               ELSE 'jpg' END
           FROM (SELECT id, content_type FROM catalog.submission_photos WHERE submission_id = $1
                 ORDER BY created_at, id LIMIT 1) sp
           WHERE p.id = $2`,
          [id, productId],
        );
      }
      if (productId && !prior.revisionOfSubmissionId && prior.initialOffer) {
        const variants = await client.query<{ id: string; label: string | null }>(
          `SELECT id, label FROM catalog.product_variants WHERE product_id=$1
           AND (label IS NOT NULL OR is_default) ORDER BY position, id`,
          [productId],
        );
        const { options, ...main } = prior.initialOffer;
        for (const variant of variants.rows) {
          // Its own price and stock when the seller gave them for this option.
          const own = options?.find((option) => option.label === variant.label);
          await this.createOfferWithClient(
            client,
            located.sellerId,
            {
              ...main,
              ...(own
                ? { priceMinor: own.priceMinor, availableQuantity: own.availableQuantity }
                : {}),
              productId,
              variantId: variant.id,
              deliveryFeeMinor: 0,
            },
            { ...context, staff: !automatic },
          );
        }
      }
      await client.query(
        `UPDATE catalog.product_submissions SET status=$2,product_id=$3,review_reason=$4,
        reviewed_by=$5,reviewed_at=clock_timestamp(),row_version=row_version+1 WHERE id=$1`,
        [id, data.decision, productId, reason, context.actorUserId],
      );
      const submission = await submissionById(client, id);
      await recordSubmission(client, submission, context, !automatic);
      return submission;
    });
  }

  /**
   * Approves the seller's pending proposal at once when automatic approval applies (for
   * everyone or for this seller) and it has its photo (a revision keeps the product's photos).
   * Otherwise it stays pending for staff; either way the proposal is returned.
   */
  public async autoApproveSubmission(
    sellerId: string,
    id: string,
    context: CatalogWriteContext,
  ): Promise<ProductSubmission> {
    UuidSchema.parse(sellerId);
    UuidSchema.parse(id);
    const current = await this.getProductSubmission(sellerId, id);
    if (current === null) throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
    if (current.status !== 'PENDING_REVIEW') return current;
    // Texts still to write by the team (« Aidez-moi », a language left out): staff review it.
    if (current.helpRequested || current.missingLanguage) return current;
    const client = await this.pool.connect();
    const automatic = await autoApproves(client, sellerId).finally(() => client.release());
    if (!automatic) return current;
    try {
      return await this.reviewProduct(
        id,
        { decision: 'APPROVED', expectedVersion: current.rowVersion },
        context,
        true,
      );
    } catch (error) {
      // No photo yet, or a category closed meanwhile: staff decide as before.
      if (
        error instanceof CatalogWriteError &&
        ['PHOTO_REQUIRED', 'PRODUCT_NOT_AVAILABLE', 'PRODUCT_STATE_CONFLICT'].includes(error.code)
      )
        return current;
      throw error;
    }
  }

  /** The automatic approval switch: for everyone, and the sellers switched on one by one. */
  public async getModerationSettings(): Promise<{
    autoApprove: boolean;
    sellerIds: string[];
  }> {
    const result = await this.pool.query<{ autoApprove: boolean; sellerIds: string[] }>(
      `SELECT COALESCE((SELECT auto_approve FROM catalog.moderation_settings WHERE singleton), false)
         AS "autoApprove",
       COALESCE((SELECT array_agg(id ORDER BY id) FROM sellers.sellers WHERE auto_approve), '{}')
         AS "sellerIds"`,
    );
    return {
      autoApprove: result.rows[0]?.autoApprove ?? false,
      sellerIds: result.rows[0]?.sellerIds ?? [],
    };
  }

  /** Staff switch automatic approval for everyone (sellerId null) or for one seller. */
  public async setAutoApprove(
    actorUserId: string,
    sellerId: string | null,
    autoApprove: boolean,
    correlationId: string,
  ): Promise<void> {
    UuidSchema.parse(actorUserId);
    CorrelationIdSchema.parse(correlationId);
    if (sellerId !== null) UuidSchema.parse(sellerId);
    await transaction(this.pool, async (client) => {
      const changed =
        sellerId === null
          ? await client.query(
              `UPDATE catalog.moderation_settings SET auto_approve=$1, updated_by=$2,
                 updated_at=clock_timestamp() WHERE singleton`,
              [autoApprove, actorUserId],
            )
          : await client.query('UPDATE sellers.sellers SET auto_approve=$2 WHERE id=$1', [
              sellerId,
              autoApprove,
            ]);
      if (changed.rowCount !== 1) throw new CatalogWriteError('SELLER_NOT_APPROVED');
      await client.query(
        `INSERT INTO platform.audit_events
           (occurred_at, actor_type, actor_id, scope_snapshot, action, outcome, entity_type,
            entity_id, entity_version, correlation_id, after_data)
         VALUES (clock_timestamp(), 'staff', $1, '{"type":"GLOBAL"}'::jsonb,
           'catalog.auto_approval_changed', 'SUCCEEDED', $2, $3, NULL, $4, $5::jsonb)`,
        [
          actorUserId,
          sellerId === null ? 'marketplace' : 'seller',
          sellerId,
          correlationId,
          JSON.stringify({ autoApprove }),
        ],
      );
    });
  }

  /**
   * One page of the public catalogue, sorted and filtered in the database (so sorting covers
   * every product, not just the first page), with the total number of matches.
   */
  public async listProducts(
    input: ListProductsInput = {},
    similar = false,
  ): Promise<CatalogProductList> {
    const parsed = ListProductsInputSchema.parse(input);
    const pageSize = parsed.limit ?? 24;
    const page = parsed.page ?? 1;
    const order = {
      // In-stock products first; with a search, title matches before description matches.
      recommended: `public_offers.in_stock DESC,
        CASE WHEN $1::text IS NOT NULL AND (${MATCHES('p.title_fr')} OR ${MATCHES('p.title_ar')} OR ${MATCHES('p.title_en')}) THEN 0 ELSE 1 END,
        p.slug`,
      'price-asc': 'public_offers.best_price ASC, p.slug',
      'price-desc': 'public_offers.best_price DESC, p.slug',
      fastest: 'public_offers.fastest_days ASC, public_offers.best_price ASC, p.slug',
      newest: 'p.created_at DESC, p.slug',
      flash: 'public_offers.flash_ends ASC, p.slug',
    }[parsed.flash ? 'flash' : (parsed.sort ?? 'recommended')];
    // $4/$5: price range of the lowest current offer price (null: no bound).
    const filter = `${parsed.available ? 'AND public_offers.in_stock' : ''}
      ${parsed.flash ? 'AND public_offers.flash_ends IS NOT NULL' : ''}
      ${parsed.importOnly ? `AND ${LIVE_OFFER('fo.preorder')}` : ''}
      AND ($4::bigint IS NULL OR public_offers.best_price >= $4)
      AND ($5::bigint IS NULL OR public_offers.best_price <= $5)
      AND ($6::text[] IS NULL OR p.slug = ANY($6::text[]))
      AND ($7::uuid IS NULL OR EXISTS (${DELIVERS_TO('p.id', '$7')}))
      AND ($8::text IS NULL OR EXISTS (${NEAR('p.id', '$7', '$8')}))
      AND ($9::int IS NULL OR ${LIVE_OFFER('fo.handling_days <= $9 AND NOT fo.preorder AND fo.available_quantity > 0')})
      AND ($10::boolean IS NOT TRUE OR ${LIVE_OFFER(`${PROMO_ACTIVE('fo')} AND fo.available_quantity > 0`)})
      AND ($11::boolean IS NOT TRUE OR ${LIVE_OFFER('NOT fo.preorder')})
      AND ($12::boolean IS NOT TRUE OR ${LIVE_OFFER(`${VERIFIED_AT('fs')} IS NOT NULL`)})
      AND ($13::boolean IS NOT TRUE OR ${LIVE_OFFER(`EXISTS (SELECT 1 FROM sellers.free_shipping fsh
        WHERE fsh.seller_id = fo.seller_id AND fsh.enabled
          AND fsh.min_subtotal_minor <= ${STARTING_PRICE('fo')}
          AND sellers.free_shipping_covers(fsh.wilaya_ids, fsh.commune_ids,
            (SELECT wilaya_id FROM locations.communes WHERE id = $7::uuid), $7::uuid))`)})
      AND ($14::boolean IS NOT TRUE OR ${LIVE_OFFER(`EXISTS (SELECT 1 FROM sellers.wilaya_delivery_rates sdr
        WHERE sdr.seller_id = fo.seller_id AND sdr.enabled AND sdr.stop_desk_fee_minor IS NOT NULL
          AND ($7::uuid IS NULL OR sdr.wilaya_id = (SELECT wilaya_id FROM locations.communes WHERE id = $7::uuid)))`)})
      AND ($15::int IS NULL OR (SELECT avg(pr.rating) FROM commerce.product_reviews pr
        WHERE pr.product_id = p.id AND pr.status = 'PUBLISHED') >= $15)`;
    const byBrand = `AND ($16::text[] IS NULL OR EXISTS (SELECT 1 FROM jsonb_array_elements(p.specs) bsp
        WHERE bsp->>'key' = 'brand' AND lower(btrim(bsp->>'value')) = ANY($16::text[])))`;
    const values = [
      // NFKC turns Arabic presentation forms, full-width letters and ligatures into plain text.
      parsed.query ? `%${escapeCatalogSearch(parsed.query.normalize('NFKC'))}%` : null,
      parsed.category ?? null,
      parsed.seller ?? null,
      parsed.minPrice ?? null,
      parsed.maxPrice ?? null,
      parsed.slugs ?? null,
      parsed.deliversTo ?? null,
      parsed.near ?? null,
      parsed.maxHandlingDays ?? null,
      parsed.promo ?? null,
      parsed.readyOnly ?? null,
      parsed.verified ?? null,
      parsed.freeShipping ?? null,
      parsed.stopDesk ?? null,
      parsed.minRating ?? null,
      parsed.brands?.map((brand) => brand.toLowerCase()) ?? null,
      ...(similar ? [similarTitlePatterns(parsed.query)] : []),
    ];
    const from = publicProducts(50, similar ? '$17' : undefined);
    const result = await this.pool.query<{ product: unknown; total: string }>(
      `
      SELECT ${PRODUCT_JSON}, count(*) OVER () AS total ${from} ${filter} ${byBrand}
      ORDER BY ${order}, p.id LIMIT $${similar ? 18 : 17} OFFSET $${similar ? 19 : 18}
    `,
      [...values, pageSize, (page - 1) * pageSize],
    );
    let total = Number(result.rows[0]?.total ?? 0);
    if (result.rows.length === 0 && page > 1) {
      const counted = await this.pool.query<{ total: string }>(
        `SELECT count(*) AS total ${from} ${filter} ${byBrand}`,
        values,
      );
      total = Number(counted.rows[0]?.total ?? 0);
    }
    if (total === 0 && !similar && similarTitlePatterns(parsed.query).length > 0)
      return this.listProducts(input, true);
    // The « Marque » filter's choices: brands of every match, the brand filter itself left out.
    const brands = await this.pool.query<{ name: string; count: string }>(
      `SELECT min(b.name) AS name, count(*) AS count
       FROM (SELECT p.specs ${from} ${filter} AND ($16::text[] IS NULL OR true)) x
       CROSS JOIN LATERAL (SELECT DISTINCT btrim(bsp->>'value') AS name FROM jsonb_array_elements(x.specs) bsp
         WHERE bsp->>'key' = 'brand' AND btrim(bsp->>'value') <> '') b
       GROUP BY lower(b.name) ORDER BY count(*) DESC, lower(b.name) LIMIT 30`,
      values,
    );
    return CatalogProductListSchema.parse({
      items: result.rows.map((row) => row.product),
      total,
      page,
      pageSize,
      ...(similar && total > 0 ? { similar: true } : {}),
      brands: brands.rows.map((row) => ({ name: row.name.slice(0, 80), count: Number(row.count) })),
    });
  }

  /** Categories with at least one product on sale, for browsing filters. */
  /**
   * The shop's departments: every open real category (even before its first product, so the
   * menu stays complete), and demo categories only while they have products on sale.
   */
  public async listCategories(query?: string, similar = false): Promise<CatalogCategoryList> {
    const parsed = ListProductsInputSchema.parse({ query });
    const result = await this.pool.query<{ category: unknown }>(
      `SELECT jsonb_build_object('slug', k.slug,
         'title', jsonb_strip_nulls(jsonb_build_object('fr', k.title_fr, 'ar', k.title_ar, 'en', k.title_en)),
         'productCount', COALESCE(counted.products, 0)) AS category
       FROM catalog.categories k
       LEFT JOIN (SELECT c.id, count(*) AS products ${publicProducts(50, similar ? '$4' : undefined)} GROUP BY c.id) counted
         ON counted.id = k.id
       WHERE counted.products > 0
         OR ($1::text IS NULL AND k.status = 'ACTIVE' AND k.moderation_status = 'APPROVED'
           AND k.restriction_class = 'STANDARD' AND NOT k.is_synthetic)
       ORDER BY k.slug`,
      [
        parsed.query ? `%${escapeCatalogSearch(parsed.query.normalize('NFKC'))}%` : null,
        null,
        null,
        ...(similar ? [similarTitlePatterns(parsed.query)] : []),
      ],
    );
    if (result.rows.length === 0 && !similar && similarTitlePatterns(parsed.query).length > 0)
      return this.listCategories(query, true);
    return CatalogCategoryListSchema.parse({ items: result.rows.map((row) => row.category) });
  }

  public async getProduct(slug: string): Promise<CatalogProduct | null> {
    const parsed = CatalogSlugSchema.parse(slug);
    const result = await this.pool.query<{
      product: Record<string, unknown>;
      gallery: unknown;
      specs: unknown;
      variantKind: string | null;
      variants: unknown;
    }>(
      `
      SELECT ${PRODUCT_JSON}, ${galleryOf('p.id', MEDIA_URL)} AS gallery, p.specs,
        p.variant_kind AS "variantKind", ${variantsOf('p.id')} AS variants
      ${publicProducts(300)} AND p.slug = $4
    `,
      [null, null, null, parsed],
    );
    const row = result.rows[0];
    return row === undefined
      ? null
      : CatalogProductSchema.parse({
          ...row.product,
          gallery: row.gallery,
          specs: row.specs,
          ...(row.variants ? { variantKind: row.variantKind, variants: row.variants } : {}),
        });
  }

  public async getSeller(slug: string): Promise<CatalogSeller | null> {
    const result = await this.pool.query<{ seller: unknown }>(
      `
      SELECT jsonb_build_object('id', id, 'slug', slug, 'name', name,
        'description', jsonb_strip_nulls(jsonb_build_object('fr', description_fr, 'ar', description_ar, 'en', description_en)),
        'holidayUntil', CASE WHEN holiday_until > now() THEN ${utcIso('holiday_until')} END,
        -- Law 18-05 identity, shown once complete.
        'legal', CASE WHEN legal_name IS NOT NULL AND register_kind IS NOT NULL
          AND register_number IS NOT NULL AND tax_id IS NOT NULL AND legal_address IS NOT NULL
          AND contact_phone IS NOT NULL AND contact_email IS NOT NULL
          THEN jsonb_build_object('legalName', legal_name, 'registerKind', register_kind,
            'registerNumber', register_number, 'taxId', tax_id, 'address', legal_address,
            'phone', contact_phone, 'email', contact_email) END,
        'logoUrl', logo_url, 'proBanner', CASE WHEN plan='PRO' THEN pro_banner END,
        'whatsapp', whatsapp_phone)
        || jsonb_strip_nulls(jsonb_build_object('verifiedAt', ${VERIFIED_AT('s')}))
        -- The social accounts it filled in (owner, 2026-12-22).
        || CASE WHEN COALESCE(instagram, facebook, tiktok) IS NULL THEN '{}'::jsonb
          ELSE jsonb_build_object('socials', jsonb_strip_nulls(jsonb_build_object(
            'instagram', instagram, 'facebook', facebook, 'tiktok', tiktok))) END
        -- Wilayas it delivers to now, by the same rule as checkout (home or courier office).
        || jsonb_build_object('deliveryWilayas', (SELECT count(DISTINCT x.wilaya_id) FROM (
            SELECT c.wilaya_id FROM sellers.delivery_rates r
              JOIN locations.communes c ON c.id = r.commune_id
              LEFT JOIN sellers.wilaya_delivery_rates wr
                ON wr.seller_id = r.seller_id AND wr.wilaya_id = c.wilaya_id
             WHERE r.seller_id = s.id
               AND ((NOT r.use_wilaya_rate AND r.enabled) OR (r.use_wilaya_rate AND wr.enabled))
            UNION SELECT wr.wilaya_id FROM sellers.wilaya_delivery_rates wr
             WHERE wr.seller_id = s.id AND wr.enabled AND wr.stop_desk_fee_minor IS NOT NULL
          ) x)) AS seller
      FROM sellers.sellers s WHERE slug = $1 AND status = 'APPROVED'
    `,
      [CatalogSlugSchema.parse(slug)],
    );
    return result.rows[0] === undefined ? null : CatalogSellerSchema.parse(result.rows[0].seller);
  }

  public async listSellerOffers(actorSellerId: string): Promise<readonly SellerOffer[]> {
    const result = await this.pool.query(
      `
      SELECT ${OFFER_COLUMNS},
        (SELECT count(*)::int FROM commerce.stock_alerts a
         WHERE a.product_id = offers.product_id AND a.notified_at IS NULL) AS "waitingCustomers"
      FROM offers.offers WHERE seller_id = $1 AND status <> 'WITHDRAWN'
      ORDER BY created_at DESC, id LIMIT 100
    `,
      [UuidSchema.parse(actorSellerId)],
    );
    return result.rows.map((row: unknown) => SellerOfferSchema.parse(row));
  }

  /** Any offer by id (staff tools), whoever sells it. */
  public async findOffer(offerId: string): Promise<SellerOffer | null> {
    const result = await this.pool.query(
      `SELECT ${OFFER_COLUMNS} FROM offers.offers WHERE id = $1`,
      [UuidSchema.parse(offerId)],
    );
    return result.rows[0] ? SellerOfferSchema.parse(result.rows[0]) : null;
  }

  public async listPendingOffers(): Promise<readonly SellerOffer[]> {
    const result = await this.pool.query(`
      SELECT ${OFFER_COLUMNS} FROM offers.offers
      WHERE status = 'PENDING_REVIEW' ORDER BY created_at, id LIMIT 100
    `);
    return result.rows.map((row: unknown) => SellerOfferSchema.parse(row));
  }

  public async getSellerOffer(sellerId: string, offerId: string): Promise<SellerOffer | null> {
    const result = await this.pool.query(
      `SELECT ${OFFER_COLUMNS} FROM offers.offers WHERE seller_id=$1 AND id=$2`,
      [UuidSchema.parse(sellerId), UuidSchema.parse(offerId)],
    );
    return result.rows[0] ? SellerOfferSchema.parse(result.rows[0]) : null;
  }

  /**
   * « Masquer » (live → PAUSED), « Remettre en vente » (PAUSED → APPROVED, no new review) and
   * « Supprimer » (→ WITHDRAWN: gone from the shop and its lists, kept for past orders; orders
   * already placed are still delivered).
   */
  public async setOfferVisibility(
    sellerId: string,
    offerId: string,
    input: OfferVisibilityInput,
    context: CatalogWriteContext,
  ): Promise<SellerOffer> {
    UuidSchema.parse(sellerId);
    UuidSchema.parse(offerId);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    const data = OfferVisibilityInputSchema.parse(input);
    return transaction(this.pool, async (client) => {
      await lockSeller(client, sellerId);
      const found = await client.query(
        `SELECT ${OFFER_COLUMNS} FROM offers.offers WHERE id=$1 AND seller_id=$2 FOR UPDATE`,
        [offerId, sellerId],
      );
      if (!found.rows[0]) throw new CatalogWriteError('OFFER_NOT_FOUND');
      const prior = SellerOfferSchema.parse(found.rows[0]);
      if (prior.rowVersion !== data.expectedVersion)
        throw new CatalogWriteError('OFFER_STATE_CONFLICT');
      const next =
        data.action === 'HIDE'
          ? prior.status === 'APPROVED'
            ? 'PAUSED'
            : null
          : data.action === 'SHOW'
            ? prior.status === 'PAUSED'
              ? 'APPROVED'
              : null
            : prior.status === 'WITHDRAWN'
              ? null
              : 'WITHDRAWN';
      if (next === null) throw new CatalogWriteError('OFFER_STATE_CONFLICT');
      const result = await client.query(
        `UPDATE offers.offers SET status=$3, rejection_reason=NULL, row_version=row_version+1
         WHERE id=$1 AND seller_id=$2 RETURNING ${OFFER_COLUMNS}`,
        [offerId, sellerId, next],
      );
      const offer = SellerOfferSchema.parse(result.rows[0]);
      await recordMutation(
        client,
        offer,
        UuidSchema.parse(prior.variantId),
        context,
        next === 'APPROVED' ? 'offer.activated' : 'offer.updated',
        next === 'APPROVED',
      );
      return offer;
    });
  }

  /**
   * « Supprimer » one of the shop's products: a proposal under review is withdrawn; an approved
   * product leaves the shop's lists and every offer of the shop on it is withdrawn (past orders
   * keep it); a refused proposal just leaves the lists.
   */
  public async removeProduct(
    sellerId: string,
    submissionId: string,
    context: CatalogWriteContext,
  ): Promise<void> {
    UuidSchema.parse(sellerId);
    UuidSchema.parse(submissionId);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    await transaction(this.pool, async (client) => {
      await lockSeller(client, sellerId);
      const found = await client.query<{ status: string; product_id: string | null }>(
        `SELECT status, product_id FROM catalog.product_submissions
         WHERE id=$1 AND seller_id=$2 AND removed_at IS NULL FOR UPDATE`,
        [submissionId, sellerId],
      );
      const submission = found.rows[0];
      if (!submission || submission.status === 'WITHDRAWN')
        throw new CatalogWriteError('PRODUCT_NOT_AVAILABLE');
      const productId = submission.product_id;
      // This proposal and, for an approved product, its other proposals and changes.
      const family = `seller_id=$1 AND removed_at IS NULL AND (id=$2
        OR ($3::uuid IS NOT NULL AND (product_id=$3 OR revision_of_submission_id IN
          (SELECT id FROM catalog.product_submissions WHERE product_id=$3))))`;
      await client.query(
        `UPDATE catalog.product_submissions SET status='WITHDRAWN', reviewed_by=$4,
           reviewed_at=clock_timestamp(), row_version=row_version+1
         WHERE ${family} AND status='PENDING_REVIEW'`,
        [sellerId, submissionId, productId, context.actorUserId],
      );
      await client.query(
        `UPDATE catalog.product_submissions SET removed_at=clock_timestamp() WHERE ${family}`,
        [sellerId, submissionId, productId],
      );
      if (productId === null) return;
      const withdrawn = await client.query(
        `UPDATE offers.offers SET status='WITHDRAWN', rejection_reason=NULL,
           row_version=row_version+1
         WHERE seller_id=$1 AND product_id=$2 AND status <> 'WITHDRAWN'
         RETURNING ${OFFER_COLUMNS}`,
        [sellerId, productId],
      );
      for (const row of withdrawn.rows) {
        const offer = SellerOfferSchema.parse(row);
        await recordMutation(
          client,
          offer,
          UuidSchema.parse(offer.variantId),
          context,
          'offer.updated',
        );
      }
    });
  }

  public async updateOffer(
    sellerId: string,
    offerId: string,
    input: UpdateOfferInput,
    context: CatalogWriteContext,
  ): Promise<SellerOffer> {
    UuidSchema.parse(sellerId);
    UuidSchema.parse(offerId);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    const data = UpdateOfferInputSchema.parse(input);
    return transaction(this.pool, async (client) => {
      // Same seller -> offer lock order as checkout and approval. Ownership precedes lookup.
      await lockSeller(client, sellerId);
      const found = await client.query(
        `SELECT ${OFFER_COLUMNS} FROM offers.offers WHERE id=$1 AND seller_id=$2 FOR UPDATE`,
        [offerId, sellerId],
      );
      if (!found.rows[0]) throw new CatalogWriteError('OFFER_NOT_FOUND');
      const prior = SellerOfferSchema.parse(found.rows[0]);
      if (!['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'PAUSED'].includes(prior.status))
        throw new CatalogWriteError('OFFER_STATE_CONFLICT');
      if (prior.rowVersion !== data.expectedVersion)
        throw new CatalogWriteError('OFFER_STATE_CONFLICT');
      // A refused offer is resubmitted by saving it, even unchanged.
      const resubmit = prior.status === 'REJECTED';
      const promotion = data.promotion === undefined ? (prior.promotion ?? null) : data.promotion;
      const packs = data.packs ?? prior.packs ?? [];
      const sellsUnit = data.sellsUnit ?? prior.sellsUnit ?? true;
      if (
        !resubmit &&
        JSON.stringify(prior.promotion ?? null) === JSON.stringify(promotion) &&
        prior.priceMinor === data.priceMinor &&
        prior.availableQuantity === data.availableQuantity &&
        prior.handlingDays === data.handlingDays &&
        JSON.stringify(prior.preorder ?? null) === JSON.stringify(data.preorder ?? null) &&
        JSON.stringify(prior.packs ?? []) === packColumns(packs, sellsUnit)[0] &&
        (prior.sellsUnit ?? true) === sellsUnit
      )
        return prior;
      // A new or changed promotion is measured from the price before a recent raise (owner,
      // 2026-12-23): the trigger of migration 000127 keeps it for 30 days.
      let reference: number | undefined;
      if (
        promotion &&
        (JSON.stringify(prior.promotion ?? null) !== JSON.stringify(promotion) ||
          prior.priceMinor !== data.priceMinor)
      ) {
        const raise = await client.query<{
          beforeRaiseMinor: number | null;
          raisedAt: string | null;
        }>(
          `SELECT price_before_raise_minor AS "beforeRaiseMinor", ${utcIso('price_raised_at')} AS "raisedAt"
             FROM offers.offers WHERE id=$1`,
          [offerId],
        );
        const before = promotionReferencePrice(prior.priceMinor, raise.rows[0] ?? null);
        reference =
          data.priceMinor > prior.priceMinor
            ? Math.min(data.priceMinor, before)
            : promotionReferencePrice(data.priceMinor, raise.rows[0] ?? null);
      }
      // Leave room for every outstanding reservation to be released without exceeding the cap.
      const reserved = await client.query<{ quantity: string }>(
        `SELECT COALESCE(sum(quantity),0)::text AS quantity FROM commerce.stock_reservations WHERE offer_id=$1 AND released_at IS NULL AND consumed_at IS NULL`,
        [offerId],
      );
      if (data.availableQuantity + Number(reserved.rows[0]?.quantity ?? 0) > 1_000_000)
        throw new CatalogWriteError('OFFER_STATE_CONFLICT');
      // A corrected refused offer goes back to staff, or live at once with automatic approval.
      const automatic = prior.status === 'REJECTED' && (await autoApproves(client, sellerId));
      const result = await client.query(
        `UPDATE offers.offers SET price_minor=$3,available_quantity=$4,handling_days=$5,
           preorder=$6,preorder_min_days=$7,preorder_max_days=$8,preorder_origin=$9,
           status=CASE WHEN status='REJECTED' THEN $13 ELSE status END,
           approved_at=CASE WHEN $13='APPROVED' AND status='REJECTED' THEN clock_timestamp()
             ELSE approved_at END,
           approved_by=CASE WHEN $13='APPROVED' AND status='REJECTED' THEN $14::uuid
             ELSE approved_by END,
           rejection_reason=NULL,
           promo_price_minor=$10,promo_starts_at=$11,promo_ends_at=$12,
           preorder_deposit_percent=$15, packs=$16::jsonb, sells_unit=$17,
           row_version=row_version+1 WHERE id=$1 AND seller_id=$2 RETURNING ${OFFER_COLUMNS}`,
        [
          offerId,
          sellerId,
          data.priceMinor,
          data.availableQuantity,
          data.handlingDays,
          ...preorderColumns(data.preorder),
          ...promotionColumns(data.priceMinor, promotion, reference),
          automatic ? 'APPROVED' : 'PENDING_REVIEW',
          context.actorUserId,
          data.preorder?.depositPercent ?? null,
          ...packColumns(packs, sellsUnit),
        ],
      );
      const offer = SellerOfferSchema.parse(result.rows[0]);
      // No publication, product identity, shipping rates or existing order snapshot is changed.
      const variant = await client.query<{ id: string }>(
        'SELECT variant_id AS id FROM offers.offers WHERE id=$1',
        [offerId],
      );
      await recordMutation(
        client,
        offer,
        UuidSchema.parse(variant.rows[0]?.id),
        context,
        automatic ? 'offer.activated' : 'offer.updated',
        automatic,
      );
      return offer;
    });
  }

  public async createOffer(
    actorSellerId: string,
    input: CreateOfferInput,
    context: CatalogWriteContext,
  ): Promise<SellerOffer> {
    const sellerId = UuidSchema.parse(actorSellerId);
    const data = CreateOfferInputSchema.parse(input);
    UuidSchema.parse(context.actorUserId);
    CorrelationIdSchema.parse(context.correlationId);
    return transaction(this.pool, (client) =>
      this.createOfferWithClient(client, sellerId, data, context),
    );
  }

  private async createOfferWithClient(
    client: PoolClient,
    sellerId: string,
    data: CreateOfferInput,
    context: CatalogWriteContext,
  ): Promise<SellerOffer> {
    await lockSeller(client, sellerId);
    // Free plan: a limited number of live or pending offers; Pro has no limit.
    const plan = await client.query<{ plan: string; limit: number; count: string }>(
      `SELECT s.plan, b.free_offer_limit AS limit,
           (SELECT count(*) FROM offers.offers o
            WHERE o.seller_id = s.id AND o.status IN ('APPROVED', 'PENDING_REVIEW', 'PAUSED')) AS count
         FROM sellers.sellers s CROSS JOIN billing.settings b WHERE s.id = $1`,
      [sellerId],
    );
    const usage = plan.rows[0];
    if (usage && usage.plan === 'FREE' && Number(usage.count) >= usage.limit)
      throw new CatalogWriteError('PLAN_LIMIT');
    const variantId = await lockProduct(client, data.productId, data.variantId ?? null);
    const existing = await client.query<{ id: string; status: string }>(
      'SELECT id, status FROM offers.offers WHERE seller_id = $1 AND variant_id = $2 FOR UPDATE',
      [sellerId, variantId],
    );
    const deleted = existing.rows[0]?.status === 'WITHDRAWN' ? existing.rows[0].id : null;
    if (existing.rows.length > 0 && deleted === null)
      throw new CatalogWriteError('OFFER_ALREADY_EXISTS');
    const values = [
      sellerId,
      data.productId,
      variantId,
      data.priceMinor,
      data.availableQuantity,
      data.handlingDays,
      data.deliveryFeeMinor,
      ...preorderColumns(data.preorder),
      ...promotionColumns(data.priceMinor, data.promotion, data.priceMinor),
      // The deposit asked on a pre-order (owner, 2026-12-20).
      data.preorder?.depositPercent ?? null,
      // Packs (owner, 2026-12-21).
      ...packColumns(data.packs ?? [], data.sellsUnit ?? true),
    ];
    // Selling a deleted product again revives its offer (past orders keep pointing at it) and
    // brings the product back into the shop's lists.
    const result = deleted
      ? await client.query(
          `UPDATE offers.offers SET price_minor=$4, available_quantity=$5, handling_days=$6,
             delivery_fee_minor=$7, preorder=$8, preorder_min_days=$9, preorder_max_days=$10,
             preorder_origin=$11, promo_price_minor=$12, promo_starts_at=$13, promo_ends_at=$14,
             preorder_deposit_percent=$15, packs=$16::jsonb, sells_unit=$17,
             status='PENDING_REVIEW', rejection_reason=NULL, row_version=row_version+1
           WHERE id=$18 AND seller_id=$1 AND product_id=$2 AND variant_id=$3
           RETURNING ${OFFER_COLUMNS}`,
          [...values, deleted],
        )
      : await client.query(
          `
        INSERT INTO offers.offers (seller_id, product_id, variant_id, price_minor,
          available_quantity, handling_days, delivery_fee_minor,
          preorder, preorder_min_days, preorder_max_days, preorder_origin,
          promo_price_minor, promo_starts_at, promo_ends_at, preorder_deposit_percent,
          packs, sells_unit)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17) RETURNING ${OFFER_COLUMNS}
      `,
          values,
        );
    if (deleted)
      await client.query(
        `UPDATE catalog.product_submissions SET removed_at = NULL
         WHERE seller_id = $1 AND product_id = $2 AND removed_at IS NOT NULL`,
        [sellerId, data.productId],
      );
    const offer = SellerOfferSchema.parse(result.rows[0]);
    await recordMutation(client, offer, variantId, context, 'offer.created');
    if (!(await autoApproves(client, sellerId))) return offer;
    // Automatic approval: live at once, approved by the seller's own action.
    const approved = await client.query(
      `UPDATE offers.offers SET status = 'APPROVED', row_version = row_version + 1,
           approved_at = clock_timestamp(), approved_by = $2 WHERE id = $1
         RETURNING ${OFFER_COLUMNS}`,
      [offer.id, context.actorUserId],
    );
    const live = SellerOfferSchema.parse(approved.rows[0]);
    await recordMutation(client, live, variantId, context, 'offer.activated', true);
    return live;
  }

  public async approveOffer(
    actorUserId: string,
    offerId: string,
    correlationId: string,
  ): Promise<SellerOffer> {
    const context = {
      actorUserId: UuidSchema.parse(actorUserId),
      correlationId: CorrelationIdSchema.parse(correlationId),
    };
    const id = UuidSchema.parse(offerId);
    return transaction(this.pool, async (client) => {
      const located = await client.query<{
        sellerId: string;
        productId: string;
        variantId: string;
      }>(
        'SELECT seller_id AS "sellerId", product_id AS "productId", variant_id AS "variantId" FROM offers.offers WHERE id = $1',
        [id],
      );
      const location = located.rows[0];
      if (location === undefined) throw new CatalogWriteError('OFFER_NOT_FOUND');
      await lockSeller(client, location.sellerId);
      const variantId = await lockProduct(client, location.productId, location.variantId);
      const locked = await client.query(
        `
        SELECT ${OFFER_COLUMNS} FROM offers.offers
        WHERE id = $1 AND seller_id = $2 AND product_id = $3 AND variant_id = $4 FOR UPDATE
      `,
        [id, location.sellerId, location.productId, variantId],
      );
      if (locked.rows[0] === undefined) throw new CatalogWriteError('OFFER_NOT_FOUND');
      const prior = SellerOfferSchema.parse(locked.rows[0]);
      if (prior.status !== 'PENDING_REVIEW') throw new CatalogWriteError('OFFER_NOT_PENDING');
      const updated = await client.query(
        `
        UPDATE offers.offers SET status = 'APPROVED', row_version = row_version + 1,
          approved_at = clock_timestamp(), approved_by = $2 WHERE id = $1
        RETURNING ${OFFER_COLUMNS}
      `,
        [id, context.actorUserId],
      );
      const offer = SellerOfferSchema.parse(updated.rows[0]);
      await recordMutation(client, offer, variantId, context, 'offer.activated');
      return offer;
    });
  }

  /** Staff refuses a pending offer; the seller sees the reason and can edit to resubmit. */
  public async rejectOffer(
    actorUserId: string,
    offerId: string,
    reason: string,
    correlationId: string,
  ): Promise<SellerOffer> {
    const context = {
      actorUserId: UuidSchema.parse(actorUserId),
      correlationId: CorrelationIdSchema.parse(correlationId),
    };
    const id = UuidSchema.parse(offerId);
    const text = RejectOfferInputSchema.parse({ reason }).reason;
    return transaction(this.pool, async (client) => {
      const located = await client.query<{ sellerId: string; variantId: string }>(
        'SELECT seller_id AS "sellerId", variant_id AS "variantId" FROM offers.offers WHERE id = $1',
        [id],
      );
      const location = located.rows[0];
      if (location === undefined) throw new CatalogWriteError('OFFER_NOT_FOUND');
      await lockSeller(client, location.sellerId);
      const locked = await client.query(
        `SELECT ${OFFER_COLUMNS} FROM offers.offers WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
        [id, location.sellerId],
      );
      if (locked.rows[0] === undefined) throw new CatalogWriteError('OFFER_NOT_FOUND');
      if (SellerOfferSchema.parse(locked.rows[0]).status !== 'PENDING_REVIEW')
        throw new CatalogWriteError('OFFER_NOT_PENDING');
      const updated = await client.query(
        `UPDATE offers.offers SET status = 'REJECTED', rejection_reason = $2,
           row_version = row_version + 1 WHERE id = $1 RETURNING ${OFFER_COLUMNS}`,
        [id, text],
      );
      const offer = SellerOfferSchema.parse(updated.rows[0]);
      await recordMutation(client, offer, location.variantId, context, 'offer.rejected');
      return offer;
    });
  }
}
