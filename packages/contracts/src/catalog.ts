import { z } from 'zod';
import { SellerSocialsSchema } from './socials.js';

import { IsoTimestampSchema, UuidSchema } from './primitives.js';

export const CatalogSlugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const CatalogLocalizedTextSchema = z
  .object({
    fr: z.string().trim().min(1).max(8000),
    ar: z.string().trim().min(1).max(8000),
    /** Optional English text; English pages fall back to French. */
    en: z.string().trim().min(1).max(8000).optional(),
  })
  .strict();
const MoneyMinorSchema = z.number().int().min(0).max(2_000_000_000);
const QuantitySchema = z.number().int().min(0).max(1_000_000);

/** A seller's legal identity, shown to buyers (law 18-05 on electronic commerce). */
export const SellerLegalSchema = z
  .object({
    legalName: z.string().trim().min(2).max(160),
    registerKind: z.enum(['COMMERCE', 'ARTISAN', 'AUTO_ENTREPRENEUR']),
    registerNumber: z.string().trim().min(3).max(40),
    taxId: z
      .string()
      .trim()
      .regex(/^[0-9]{15,20}$/),
    address: z.string().trim().min(5).max(240),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{9,15}$/),
    email: z.email().max(254),
  })
  .strict();
export type SellerLegal = z.infer<typeof SellerLegalSchema>;

export const SellerLogoUrlSchema = z
  .string()
  .regex(/^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/);
export const CatalogSellerSchema = z
  .object({
    id: UuidSchema,
    slug: CatalogSlugSchema,
    name: z.string().trim().min(1).max(160),
    description: CatalogLocalizedTextSchema,
    /** Set while the seller is on holiday: offers come back after this time. */
    holidayUntil: IsoTimestampSchema.nullish(),
    /** Legal identity; null until the seller has filled it in. */
    legal: SellerLegalSchema.nullish(),
    /** The shop's own WhatsApp, digits with 213 (owner, 2026-12-11). */
    whatsapp: z
      .string()
      .regex(/^213[5-7][0-9]{8}$/)
      .nullish(),
    /** Square store logo uploaded by the seller (`/media/<id>.webp`), or null. */
    logoUrl: SellerLogoUrlSchema.nullish(),
    proBanner: z.string().max(160).nullish(),
    /**
     * When staff checked the seller's register document and NIF against its declared identity.
     * Absent when never checked, or when the identity changed since (migration 000056).
     */
    verifiedAt: IsoTimestampSchema.nullish(),
    /** The social accounts the shop filled in (owner, 2026-12-22); absent: none. */
    socials: SellerSocialsSchema.partial().optional(),
    /** Wilayas the shop delivers to now (its delivery rates), for « Livre dans N wilayas ». */
    deliveryWilayas: z.number().int().min(0).max(100).optional(),
  })
  .strict();

/**
 * A pre-order offer: the item is not in stock yet (often imported). The buyer sees the estimated
 * delivery window and accepts it before ordering; the stock is the number of pre-orders taken.
 */
export const PreorderSchema = z
  .object({
    minDays: z.number().int().min(1).max(180),
    maxDays: z.number().int().min(1).max(180),
    origin: z.string().trim().min(2).max(60).nullable(),
    /** The deposit the shop asks before accepting, in % of the price (owner, 2026-12-20). */
    depositPercent: z.number().int().min(5).max(100).nullish(),
  })
  .strict()
  .refine((value) => value.maxDays >= value.minDays, 'maxDays must not be below minDays');
export type Preorder = z.infer<typeof PreorderSchema>;

/** A seller's promotional price for a dated window (at most 90 days). */
export const OfferPromotionSchema = z
  .object({
    priceMinor: MoneyMinorSchema.refine((value) => value > 0),
    startsAt: IsoTimestampSchema,
    endsAt: IsoTimestampSchema,
  })
  .strict()
  .refine(
    (p) =>
      Date.parse(p.endsAt) > Date.parse(p.startsAt) &&
      Date.parse(p.endsAt) - Date.parse(p.startsAt) <= 90 * 86_400_000,
    { message: 'A promotion ends after it starts and lasts at most 90 days' },
  );
export type OfferPromotion = z.infer<typeof OfferPromotionSchema>;

/**
 * The price a promotion is measured from (owner, 2026-12-23): the offer's price, or the price
 * before a raise in the last 30 days when that was lower, so a raise just before a promotion
 * never inflates the cut shown to shoppers.
 */
export function promotionReferencePrice(
  priceMinor: number,
  raise: { readonly beforeRaiseMinor: number | null; readonly raisedAt: string | null } | null,
  now: number = Date.now(),
): number {
  if (!raise?.beforeRaiseMinor || !raise.raisedAt) return priceMinor;
  if (Date.parse(raise.raisedAt) <= now - 30 * 86_400_000) return priceMinor;
  return Math.min(priceMinor, raise.beforeRaiseMinor);
}

/** The highest promotion price allowed: at least 5 % below the reference (owner, 2026-12-23). */
export function promotionMaxPrice(referenceMinor: number): number {
  return Math.floor((referenceMinor * 95) / 100);
}

/** What a product's options are: one choice per product (e.g. T-shirt sizes or colours). */
/**
 * One kind of option, or two at once (owner, 2026-12-11): each option of a combined kind is one
 * combination written "Rouge · M" (the first kind's value, then the second's).
 */
export const VARIANT_KINDS = [
  'size',
  'color',
  'style',
  'color_size',
  'color_style',
  'size_style',
] as const;
/** The single kinds a seller picks from; two of them make a combined kind. */
export const SINGLE_VARIANT_KINDS = ['color', 'size', 'style'] as const;
/** Separator between the two values of a combined option ("Rouge · M"). */
export const VARIANT_COMBINATION_SEPARATOR = ' · ';
export const VariantKindSchema = z.enum(VARIANT_KINDS);
export type VariantKind = z.infer<typeof VariantKindSchema>;
export const VARIANT_KIND_LABELS: Readonly<
  Record<VariantKind, { readonly fr: string; readonly ar: string; readonly en: string }>
> = {
  size: { fr: 'Taille', ar: 'المقاس', en: 'Size' },
  color: { fr: 'Couleur', ar: 'اللون', en: 'Colour' },
  style: { fr: 'Modèle', ar: 'الطراز', en: 'Style' },
  color_size: { fr: 'Couleur et taille', ar: 'اللون والمقاس', en: 'Colour and size' },
  color_style: { fr: 'Couleur et modèle', ar: 'اللون والطراز', en: 'Colour and style' },
  size_style: { fr: 'Taille et modèle', ar: 'المقاس والطراز', en: 'Size and style' },
};
/** Options a product may have; each one is priced and stocked separately by sellers. */
export const MAX_VARIANTS = 30;
/** One option as shown to buyers ("M", "42", "Rouge"): the same text in every language. */
export const VariantLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  // Control characters are refused on purpose (they break emails, CSV and logs).
  // eslint-disable-next-line no-control-regex
  .regex(/^[^\u0000-\u001f\u007f]+$/);
export const ProductVariantsInputSchema = z
  .object({
    kind: VariantKindSchema,
    labels: z.array(VariantLabelSchema).min(2).max(MAX_VARIANTS),
  })
  .strict()
  .refine(
    (variants) =>
      new Set(variants.labels.map((label) => label.toLowerCase())).size === variants.labels.length,
    { message: 'Each option once', path: ['labels'] },
  );
export type ProductVariantsInput = z.infer<typeof ProductVariantsInputSchema>;
export const ProductVariantSchema = z
  .object({ id: UuidSchema, label: VariantLabelSchema })
  .strict();

/**
 * Packs (owner, 2026-12-21): up to 3 per offer, each a number of pieces at one price the shop
 * sets. Stock stays counted in pieces.
 */
export const MAX_PACKS = 3;
export const MAX_PACK_SIZE = 999;
export const OfferPackSchema = z
  .object({
    size: z.number().int().min(2).max(MAX_PACK_SIZE),
    priceMinor: MoneyMinorSchema.refine((value) => value > 0),
  })
  .strict();
export const OfferPacksSchema = z
  .array(OfferPackSchema)
  .max(MAX_PACKS)
  .refine((packs) => new Set(packs.map((pack) => pack.size)).size === packs.length, {
    message: 'Each pack size once',
  });
export type OfferPack = z.infer<typeof OfferPackSchema>;

export const CatalogOfferSchema = z
  .object({
    id: UuidSchema,
    seller: CatalogSellerSchema.pick({
      id: true,
      slug: true,
      name: true,
      verifiedAt: true,
      whatsapp: true,
      logoUrl: true,
    }),
    priceMinor: MoneyMinorSchema.refine((value) => value > 0),
    currency: z.literal('DZD'),
    availableQuantity: QuantitySchema,
    handlingDays: z.number().int().min(0).max(30),
    deliveryFeeMinor: MoneyMinorSchema,
    preorder: PreorderSchema.nullish(),
    /** Set only while a promotion runs: the seller's regular price and when the offer ends. */
    regularPriceMinor: MoneyMinorSchema.nullish(),
    /**
     * While a promotion runs and the shop raised its price in the last 30 days: the price after
     * the promotion, higher than regularPriceMinor, which is then the price before the raise.
     */
    priceAfterPromotionMinor: MoneyMinorSchema.nullish(),
    promotionEndsAt: IsoTimestampSchema.nullish(),
    /**
     * The shop's best automatic discount (owner, 2026-12-11): taken off at checkout without a
     * code, from minSubtotalMinor of this shop's items, until endsAt.
     */
    autoDiscount: z
      .object({
        percentOff: z.number().int().min(1).max(90),
        minSubtotalMinor: z.number().int().min(0),
        endsAt: IsoTimestampSchema.nullable(),
      })
      .strict()
      .nullish(),
    /**
     * The shop's free shipping (owner, 2026-12-12): free from minSubtotalMinor of this shop's
     * items, on home, office (DESK) or both; someWilayas when only chosen wilayas qualify.
     */
    freeShipping: z
      .object({
        minSubtotalMinor: z.number().int().min(0),
        modes: z.enum(['BOTH', 'HOME', 'DESK']),
        someWilayas: z.boolean(),
      })
      .strict()
      .nullish(),
    /** The option this offer sells (absent for products without options). */
    variantId: UuidSchema.optional(),
    variantLabel: VariantLabelSchema.nullish(),
    /** Its packs, smallest first; absent when it sells single pieces only. */
    packs: OfferPacksSchema.nullish(),
    /** False when the shop sells packs only (absent: single pieces are sold). */
    sellsUnit: z.boolean().nullish(),
  })
  .strict();

/** Product characteristics a seller may state; labels are translated by each app. */
export const PRODUCT_SPEC_KEYS = [
  'brand',
  'model',
  'material',
  'color',
  'size',
  'dimensions',
  'weight',
  'capacity',
  'power',
  'warranty',
  'origin',
] as const;
export type ProductSpecKey = (typeof PRODUCT_SPEC_KEYS)[number];
export const PRODUCT_SPEC_LABELS: Readonly<
  Record<ProductSpecKey, { readonly fr: string; readonly ar: string; readonly en: string }>
> = {
  brand: { fr: 'Marque', ar: 'العلامة التجارية', en: 'Brand' },
  model: { fr: 'Modèle', ar: 'الطراز', en: 'Model' },
  material: { fr: 'Matière', ar: 'المادة', en: 'Material' },
  color: { fr: 'Couleur', ar: 'اللون', en: 'Colour' },
  size: { fr: 'Taille', ar: 'المقاس', en: 'Size' },
  dimensions: { fr: 'Dimensions', ar: 'الأبعاد', en: 'Dimensions' },
  weight: { fr: 'Poids', ar: 'الوزن', en: 'Weight' },
  capacity: { fr: 'Capacité', ar: 'السعة', en: 'Capacity' },
  power: { fr: 'Puissance', ar: 'القدرة', en: 'Power' },
  warranty: { fr: 'Garantie', ar: 'الضمان', en: 'Warranty' },
  origin: { fr: 'Pays de fabrication', ar: 'بلد الصنع', en: 'Country of manufacture' },
};
export const ProductSpecSchema = z
  .object({
    key: z.enum(PRODUCT_SPEC_KEYS),
    // One line of plain text, as written by the seller.
    value: z
      .string()
      .trim()
      .min(1)
      .max(120)
      // Control characters are refused on purpose (they break emails, CSV and logs).
      // eslint-disable-next-line no-control-regex
      .regex(/^[^\u0000-\u001f\u007f]+$/),
  })
  .strict();
export const ProductSpecsSchema = z
  .array(ProductSpecSchema)
  .max(PRODUCT_SPEC_KEYS.length)
  .refine((specs) => new Set(specs.map((spec) => spec.key)).size === specs.length, {
    message: 'Each characteristic may appear once.',
  });
export type ProductSpec = z.infer<typeof ProductSpecSchema>;

/** A seller photo served by the API: `/media/<uuid>.<ext>`. */
export const MediaUrlSchema = z
  .string()
  .regex(
    /^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/,
  );
/** A new product proposal carries 1 or 2 photos (at least 1 before staff can approve it). */
export const MAX_PROPOSAL_PHOTOS = 2;
/** Proposal photos are stored under 2 megapixels. */
export const PROPOSAL_PHOTO_MAX_PIXELS = 1_990_000;
/** Extra photos a product may show after its cover photo. */
export const MAX_GALLERY_PHOTOS = 7;
export const GalleryPhotoSchema = z.object({ id: UuidSchema, url: MediaUrlSchema }).strict();
export type GalleryPhoto = z.infer<typeof GalleryPhotoSchema>;

export const CatalogProductSchema = z
  .object({
    id: UuidSchema,
    slug: CatalogSlugSchema,
    title: CatalogLocalizedTextSchema,
    description: CatalogLocalizedTextSchema,
    category: z.object({ slug: CatalogSlugSchema, title: CatalogLocalizedTextSchema }).strict(),
    // Application-owned assets, or seller photos served by the API under /media.
    imageUrl: z
      .string()
      .regex(
        /^(?:\/assets\/[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp|avif)|\/assets\/product-placeholder\.svg|\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp))$/,
      ),
    // Lists carry the 50 best offers; the product page every offer (options multiply them).
    offers: z.array(CatalogOfferSchema).min(1).max(300),
    /** Extra photos after the cover, oldest first (product page only). */
    gallery: z.array(MediaUrlSchema).max(MAX_GALLERY_PHOTOS).optional(),
    /** Seller-stated characteristics, reviewed with the product (product page only). */
    specs: ProductSpecsSchema.optional(),
    /** Options buyers choose from, in the seller's order (products with options only). */
    variantKind: VariantKindSchema.nullish(),
    variants: z.array(ProductVariantSchema).max(MAX_VARIANTS).optional(),
  })
  .strict();

export const CatalogProductListSchema = z
  .object({
    items: z.array(CatalogProductSchema).max(100),
    /** Matching products in the whole catalogue (not just this page). */
    total: z.number().int().min(0).optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
    /** No literal matches: titles within one edit of a single search term are shown. */
    similar: z.boolean().optional(),
    /** Brands among all matching products (other filters applied, not the brand one). */
    brands: z
      .array(z.object({ name: z.string().min(1).max(80), count: z.number().int().min(1) }).strict())
      .max(30)
      .optional(),
  })
  .strict();
export const CatalogSortSchema = z.enum([
  'recommended',
  'price-asc',
  'price-desc',
  'fastest',
  'newest',
]);
export type CatalogSort = z.infer<typeof CatalogSortSchema>;
/** Categories that currently have products on sale, with how many. */
export const CatalogCategoryListSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            slug: CatalogSlugSchema,
            title: CatalogLocalizedTextSchema,
            // 0: an open category before its first product.
            productCount: z.number().int().min(0),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export type CatalogCategoryList = z.infer<typeof CatalogCategoryListSchema>;
export const ListProductsInputSchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    category: CatalogSlugSchema.optional(),
    seller: CatalogSlugSchema.optional(),
    limit: z.number().int().min(1).max(100).optional(),
    page: z.number().int().min(1).max(1000).optional(),
    sort: CatalogSortSchema.optional(),
    /** Only products with at least one offer in stock. */
    available: z.boolean().optional(),
    /** Price range (minor units) of the product's lowest current offer price. */
    minPrice: MoneyMinorSchema.optional(),
    maxPrice: MoneyMinorSchema.optional(),
    /** Only these products (device favorites, recently viewed). */
    slugs: z.array(CatalogSlugSchema).min(1).max(60).optional(),
    /** Only products with at least one seller delivering to this commune (as at checkout). */
    deliversTo: UuidSchema.optional(),
    /** Only flash sales (owner, 2026-12-18): a running promotion on an offer in stock that
     * ends within FLASH_SALE_HOURS, soonest end first. */
    flash: z.boolean().optional(),
    /**
     * « Près de chez vous » (owner, 2026-12-19), with deliversTo: FREE_SHIPPING, the shop
     * delivers free to that wilaya from this item alone; LOCAL_SHOPS, the shop is in that wilaya.
     */
    near: z.enum(['FREE_SHIPPING', 'LOCAL_SHOPS']).optional(),
    /** Shop filters (owner, 2026-12-20). Brands: the product's « marque », any case. */
    brands: z.array(z.string().trim().min(1).max(80)).min(1).max(20).optional(),
    /** An offer in stock, not a pre-order, prepared within this many days (no delivery promise). */
    maxHandlingDays: z.number().int().min(1).max(30).optional(),
    /** A shop delivering free from this item's price (to the commune's wilaya when given). */
    freeShipping: z.boolean().optional(),
    /** A shop offering pickup at the courier's office (in the commune's wilaya when given). */
    stopDesk: z.boolean().optional(),
    /** A running promotion on an offer in stock. */
    promo: z.boolean().optional(),
    /** At least one offer that is not a pre-order. */
    readyOnly: z.boolean().optional(),
    /** Only products sold as pre-order imports (owner, 2026-12-21). */
    importOnly: z.boolean().optional(),
    /** At least one offer from a verified shop. */
    verified: z.boolean().optional(),
    /** Published reviews averaging at least this many stars. */
    minRating: z.number().int().min(1).max(5).optional(),
  })
  .strict()
  .refine((input) => !input.near || input.deliversTo, 'near needs deliversTo');
/** A promotion ending within this many hours is shown as a « Vente flash » with a countdown. */
export const FLASH_SALE_HOURS = 48;
/** Whether a promotion ending at endsAt is a flash sale at the instant now. */
export function isFlashSale(endsAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!endsAt) return false;
  const left = Date.parse(endsAt) - now;
  return left > 0 && left <= FLASH_SALE_HOURS * 3_600_000;
}

export const CreateOfferInputSchema = z
  .object({
    productId: UuidSchema,
    priceMinor: MoneyMinorSchema.refine((value) => value > 0),
    availableQuantity: QuantitySchema,
    handlingDays: z.number().int().min(0).max(30),
    deliveryFeeMinor: MoneyMinorSchema,
    /** Null or absent: in stock. */
    preorder: PreorderSchema.nullish(),
    /** Absent on update: unchanged. Null: no promotion. */
    promotion: OfferPromotionSchema.nullish(),
    /** Required for a product with options: which one this offer sells. Fixed once created. */
    variantId: UuidSchema.optional(),
    /**
     * « Vous vendez déjà ce produit ? » (owner, 2026-12-11): the shop chose this published
     * product from the catalogue search, so it may sell it although another shop proposed it.
     */
    fromCatalog: z.literal(true).optional(),
    /** Packs (owner, 2026-12-21). Absent on update: unchanged; on create: none. */
    packs: OfferPacksSchema.optional(),
    /** Absent on update: unchanged; on create: true. False needs at least one pack. */
    sellsUnit: z.boolean().optional(),
  })
  .strict();

export const SellerOfferSchema = CreateOfferInputSchema.extend({
  id: UuidSchema,
  sellerId: UuidSchema,
  currency: z.literal('DZD'),
  /** PAUSED: hidden by the shop (« Masquer »); WITHDRAWN: deleted by the shop, kept for orders. */
  status: z.enum(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED', 'PAUSED', 'WITHDRAWN']),
  rowVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  /** Why staff refused the offer; set only while status is REJECTED. */
  rejectionReason: z.string().max(300).nullish(),
  /** Customers waiting for this product to be back in stock (a count only; seller lists). */
  waitingCustomers: z.number().int().min(0).optional(),
  variantLabel: VariantLabelSchema.nullish(),
  /**
   * The price a promotion is measured from (promotionReferencePrice): the price, or the price
   * before a raise in the last 30 days when lower. Seller screens show it with the 5 % rule.
   */
  promotionReferenceMinor: MoneyMinorSchema.optional(),
}).strict();
/** Staff refusal of a pending offer; the reason is shown to the seller. */
export const RejectOfferInputSchema = z
  .object({ reason: z.string().trim().min(5).max(300) })
  .strict();
export type RejectOfferInput = z.infer<typeof RejectOfferInputSchema>;
export const OfferRejectedV1PayloadSchema = z
  .object({ offerId: UuidSchema, sellerId: UuidSchema, reason: z.string().min(5).max(300) })
  .strict();
export const UpdateOfferInputSchema = CreateOfferInputSchema.omit({
  productId: true,
  deliveryFeeMinor: true,
  variantId: true,
})
  .extend({
    expectedVersion: z.number().int().min(1).max(2_147_483_646),
  })
  .strict();
export const OfferUpdatedV1PayloadSchema = z
  .object({
    offerId: UuidSchema,
    sellerId: UuidSchema,
    priceMinor: MoneyMinorSchema.refine((value) => value > 0),
    availableQuantity: QuantitySchema,
    handlingDays: z.number().int().min(0).max(30),
  })
  .strict();
export type UpdateOfferInput = z.infer<typeof UpdateOfferInputSchema>;
/** « Masquer » / « Remettre en vente » / « Supprimer » on one of the shop's offers. */
export const OfferVisibilityInputSchema = z
  .object({
    action: z.enum(['HIDE', 'SHOW', 'DELETE']),
    expectedVersion: z.number().int().min(1).max(2_147_483_646),
  })
  .strict();
export type OfferVisibilityInput = z.infer<typeof OfferVisibilityInputSchema>;

export const OfferCreatedV1PayloadSchema = z
  .object({
    offerId: UuidSchema,
    sellerId: UuidSchema,
    productId: UuidSchema,
    variantId: UuidSchema,
    fulfillmentMethod: z.literal('SELLER_FULFILLED'),
  })
  .strict();

export const OfferActivatedV1PayloadSchema = z
  .object({
    offerId: UuidSchema,
    sellerId: UuidSchema,
    variantId: UuidSchema,
    price: z.object({ amountMinor: MoneyMinorSchema, currency: z.literal('DZD') }).strict(),
    fulfillmentMethod: z.literal('SELLER_FULFILLED'),
    activatedAt: IsoTimestampSchema,
  })
  .strict();

export type CatalogProduct = z.infer<typeof CatalogProductSchema>;
export type CatalogProductList = z.infer<typeof CatalogProductListSchema>;
export type CatalogSeller = z.infer<typeof CatalogSellerSchema>;
export type ListProductsInput = z.infer<typeof ListProductsInputSchema>;
export type CreateOfferInput = z.infer<typeof CreateOfferInputSchema>;
export type SellerOffer = z.infer<typeof SellerOfferSchema>;

export const CatalogEntrySchema = CatalogProductSchema.omit({ offers: true });
export const CatalogCategorySchema = z
  .object({
    id: UuidSchema,
    slug: CatalogSlugSchema,
    title: CatalogLocalizedTextSchema,
  })
  .strict();
/** Selling details held with a new proposal until its product is approved. */
export const InitialProductOfferSchema = CreateOfferInputSchema.pick({
  priceMinor: true,
  availableQuantity: true,
  handlingDays: true,
}).extend({
  /** Its own price and stock per option (owner, 2026-12-11); others use the main ones. */
  options: z
    .array(
      z
        .object({
          label: VariantLabelSchema,
          priceMinor: MoneyMinorSchema.refine((value) => value > 0),
          availableQuantity: QuantitySchema,
        })
        .strict(),
    )
    .max(MAX_VARIANTS)
    .optional(),
});

/** New products and changes (owner, 2026-12-11): a description of 40+ characters, or « Aidez-moi ». */
export const PRODUCT_DESCRIPTION_MIN = 40;
/** Brand written for handmade or unbranded items ("Sans marque / fait main" in the forms). */
export const NO_BRAND = 'Sans marque';
export const SubmitProductInputSchema = z
  .object({
    requestId: UuidSchema,
    revisionOfSubmissionId: UuidSchema.optional(),
    categoryId: UuidSchema,
    // One language is enough (owner, 2026-12-11): the team adds the other before approval.
    title: z
      .object({
        fr: z.string().trim().min(1).max(500).optional(),
        ar: z.string().trim().min(1).max(500).optional(),
        /** Optional; English pages fall back to French. */
        en: z.string().trim().min(1).max(500).optional(),
      })
      .strict(),
    description: z
      .object({
        fr: z.string().trim().min(1).max(8000).optional(),
        ar: z.string().trim().min(1).max(8000).optional(),
        en: z.string().trim().min(1).max(8000).optional(),
      })
      .strict(),
    /** « Aidez-moi »: the Atlas DZ team writes the description before approval. */
    helpRequested: z.boolean().optional(),
    specs: ProductSpecsSchema.optional(),
    /** Sizes, colours or styles; a revision lists them all (values already sold stay). */
    variants: ProductVariantsInputSchema.optional(),
    initialOffer: InitialProductOfferSchema.optional(),
  })
  .strict();
export const ReviewProductInputSchema = z.discriminatedUnion('decision', [
  z
    .object({
      decision: z.literal('APPROVED'),
      expectedVersion: z.number().int().positive().max(2_147_483_646),
      /** Texts written by the team (description asked for, missing language). */
      texts: z
        .object({
          titleFr: z.string().trim().min(1).max(500).optional(),
          titleAr: z.string().trim().min(1).max(500).optional(),
          descriptionFr: z.string().trim().min(1).max(8000).optional(),
          descriptionAr: z.string().trim().min(1).max(8000).optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      decision: z.literal('REJECTED'),
      expectedVersion: z.number().int().positive().max(2_147_483_646),
      reason: z.string().trim().min(1).max(1000),
    })
    .strict(),
]);
/** Options as stored with a submission (already validated when submitted). */
const SubmittedVariantsSchema = z
  .object({ kind: VariantKindSchema, labels: z.array(VariantLabelSchema).max(MAX_VARIANTS) })
  .strict();
/** A proposal's names as stored: both languages (the team fills one left out). */
const StoredTitleSchema = z
  .object({
    fr: z.string().trim().min(1).max(500),
    ar: z.string().trim().min(1).max(500),
    en: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export const ProductSubmissionSchema = z
  .object({
    id: UuidSchema,
    sellerId: UuidSchema,
    category: CatalogCategorySchema,
    title: StoredTitleSchema,
    description: CatalogLocalizedTextSchema,
    /** WITHDRAWN: a proposal the shop deleted before review. */
    status: z.enum(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN']),
    rowVersion: z.number().int().positive(),
    productId: UuidSchema.nullable(),
    initialOffer: InitialProductOfferSchema.nullish(),
    reviewReason: z.string().max(1000).nullable(),
    /** The seller asked the team to write the description (« Aidez-moi »). */
    helpRequested: z.boolean().optional(),
    /** The language the seller left out, for the team to add before approval. */
    missingLanguage: z.enum(['fr', 'ar']).nullish(),
    revisionOfSubmissionId: UuidSchema.nullable(),
    canRevise: z.boolean(),
    /** The product's cover photo and extra photos, once the product exists. */
    imageUrl: z.string().max(200).nullish(),
    gallery: z.array(GalleryPhotoSchema).max(MAX_GALLERY_PHOTOS).optional(),
    /** Photos attached to a proposal not yet approved (cover first); absent when none. */
    proposalPhotos: z
      .array(GalleryPhotoSchema)
      .max(MAX_GALLERY_PHOTOS + 1)
      .optional(),
    specs: ProductSpecsSchema.optional(),
    variants: SubmittedVariantsSchema.nullish(),
    previous: z
      .object({
        title: StoredTitleSchema,
        description: CatalogLocalizedTextSchema,
        specs: ProductSpecsSchema.optional(),
        variants: SubmittedVariantsSchema.nullish(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export const ProductSubmissionChangedV1PayloadSchema = ProductSubmissionSchema.pick({
  id: true,
  sellerId: true,
  status: true,
  productId: true,
});
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>;
export type SubmitProductInput = z.infer<typeof SubmitProductInputSchema>;
/**
 * What a seller must state on every new product or change (owner, 2026-12-11): brand and
 * model (customers search by them and tell similar products apart) and descriptions of 80+
 * characters in French and Arabic. Checked by the API, the Seller Center and the phone app.
 */
export function productProposalIssue(
  input: Pick<SubmitProductInput, 'title' | 'description' | 'helpRequested'>,
): 'TITLE_REQUIRED' | 'DESCRIPTION_TOO_SHORT' | null {
  // A name in French or Arabic; a description of 40+ characters in one of them, unless the
  // seller asked the team to write it (« Aidez-moi »).
  if (!input.title.fr?.trim() && !input.title.ar?.trim()) return 'TITLE_REQUIRED';
  const longest = Math.max(
    input.description.fr?.trim().length ?? 0,
    input.description.ar?.trim().length ?? 0,
  );
  if (!input.helpRequested && longest < PRODUCT_DESCRIPTION_MIN) return 'DESCRIPTION_TOO_SHORT';
  return null;
}
export type ReviewProductInput = z.infer<typeof ReviewProductInputSchema>;
export type ProductSubmission = z.infer<typeof ProductSubmissionSchema>;

/** "Tell me when it is back" for a sold-out product (customers). */
export const StockAlertStatusSchema = z.object({ waiting: z.boolean() }).strict();
export const StockAlertListSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            slug: CatalogSlugSchema,
            title: CatalogLocalizedTextSchema,
            createdAt: IsoTimestampSchema,
          })
          .strict(),
      )
      .max(50),
  })
  .strict();
export type StockAlertList = z.infer<typeof StockAlertListSchema>;

/** Seller holiday mode: hide every offer until a time (null: reopen now). */
export const SellerHolidayInputSchema = z.object({ until: IsoTimestampSchema.nullable() }).strict();

/** Questions before buying (public, anonymous) and the sellers' answers. */
export const ProductQuestionSchema = z
  .object({
    id: UuidSchema,
    body: z.string(),
    createdAt: IsoTimestampSchema,
    answers: z
      .array(
        z
          .object({
            id: UuidSchema,
            sellerId: UuidSchema,
            sellerName: z.string(),
            body: z.string(),
            createdAt: IsoTimestampSchema,
          })
          .strict(),
      )
      .max(50),
  })
  .strict();
export const ProductQuestionListSchema = z
  .object({ items: z.array(ProductQuestionSchema).max(50) })
  .strict();
export const AskQuestionInputSchema = z
  .object({ body: z.string().trim().min(5).max(500) })
  .strict();
export const AnswerQuestionInputSchema = z
  .object({ body: z.string().trim().min(2).max(1000) })
  .strict();
/** A question as the seller sees it (its product, and whether this seller answered). */
export const SellerQuestionSchema = z
  .object({
    id: UuidSchema,
    body: z.string(),
    createdAt: IsoTimestampSchema,
    product: z.object({ slug: CatalogSlugSchema, title: CatalogLocalizedTextSchema }).strict(),
    answer: z.string().nullable(),
    /** The shop closed it without answering (owner, 2026-12-24). */
    closed: z.literal(true).optional(),
  })
  .strict();
export const SellerQuestionListSchema = z
  .object({ items: z.array(SellerQuestionSchema).max(100) })
  .strict();
export type ProductQuestion = z.infer<typeof ProductQuestionSchema>;
export type ProductQuestionList = z.infer<typeof ProductQuestionListSchema>;
export type SellerQuestion = z.infer<typeof SellerQuestionSchema>;

/** A customer's report about a listing. */
export const REPORT_REASONS = [
  'COUNTERFEIT',
  'PROHIBITED',
  'MISLEADING',
  'OFFENSIVE',
  'OTHER',
] as const;
export const ReportProductInputSchema = z
  .object({
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export const ResolveReportsInputSchema = z
  .object({ action: z.enum(['DISMISS', 'REMOVE_PRODUCT']) })
  .strict();

/**
 * Automatic approval (staff switch): for every seller, or for the sellers listed. While it
 * applies, offers and product proposals skip the staff check. `approved` counts what was
 * waiting and went live when the switch was turned on.
 */
export const ModerationSettingsSchema = z
  .object({
    autoApprove: z.boolean(),
    sellerIds: z.array(UuidSchema).max(100_000),
    approved: z
      .object({ offers: z.number().int().min(0), products: z.number().int().min(0) })
      .strict()
      .optional(),
  })
  .strict();
export type ModerationSettings = z.infer<typeof ModerationSettingsSchema>;
export const SetAutoApproveInputSchema = z.object({ autoApprove: z.boolean() }).strict();

/** Staff correct an offer's price and stock (Admin, vendor page); other terms stay. */
export const AdminOfferTermsInputSchema = z
  .object({
    priceMinor: z.number().int().positive().max(2_000_000_000),
    availableQuantity: z.number().int().min(0).max(1_000_000),
    expectedVersion: z.number().int().min(1).max(2_147_483_646),
  })
  .strict();

/**
 * Staff edit everything on a published product (owner, 2026-12-11): names, descriptions,
 * category and characteristics (brand, model…). Options keep their own offers.
 */
export const AdminEditProductInputSchema = z
  .object({
    titleFr: z.string().trim().min(1).max(500),
    titleAr: z.string().trim().min(1).max(500),
    titleEn: z.string().trim().min(1).max(500).nullable().optional(),
    descriptionFr: z.string().trim().min(1).max(8000),
    descriptionAr: z.string().trim().min(1).max(8000),
    descriptionEn: z.string().trim().min(1).max(8000).nullable().optional(),
    categoryId: UuidSchema,
    specs: ProductSpecsSchema,
  })
  .strict();
export type AdminEditProductInput = z.infer<typeof AdminEditProductInputSchema>;
