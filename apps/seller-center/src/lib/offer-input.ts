import { CreateOfferInputSchema, UpdateOfferInputSchema } from '@atlas/contracts';

export type OfferValues = Readonly<
  Record<'productId' | 'price' | 'quantity' | 'handlingDays' | 'deliveryFee', string> &
    Partial<
      Record<
        | 'preorder'
        | 'preorderMin'
        | 'preorderMax'
        | 'preorderOrigin'
        | 'preorderDeposit'
        | 'promo'
        | 'promoPrice'
        | 'promoStart'
        | 'promoEnd'
        | 'variantId',
        string
      >
    >
>;
export const emptyOfferValues: OfferValues = {
  productId: '',
  price: '',
  quantity: '',
  handlingDays: '',
  deliveryFee: '',
  preorder: '',
  preorderMin: '',
  preorderMax: '',
  preorderOrigin: '',
  /** Deposit asked on a pre-order, in % of the price (owner, 2026-12-20). */
  preorderDeposit: '',
  promo: '',
  promoPrice: '',
  promoStart: '',
  promoEnd: '',
  /** The option sold, for a product with options ('' otherwise). */
  variantId: '',
};

export function moneyToMinor(value: string): number | undefined {
  const normalized = value.trim();
  if (!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(normalized)) return undefined;
  const [whole, fraction = ''] = normalized.replace(',', '.').split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) && amount <= 2_000_000_000 ? amount : undefined;
}

function integer(value: string): number | undefined {
  return /^\d{1,7}$/.test(value.trim()) ? Number(value) : undefined;
}

/** Pre-order terms when the box is ticked ("yes"); null for an item in stock. */
function preorderOf(values: OfferValues) {
  if (values.preorder !== 'yes') return {};
  const origin = (values.preorderOrigin ?? '').trim();
  return {
    preorder: {
      minDays: integer(values.preorderMin ?? ''),
      maxDays: integer(values.preorderMax ?? ''),
      origin: origin === '' ? null : origin,
      // Required here (0 is refused); older offers without one still load.
      depositPercent: integer(values.preorderDeposit ?? '') ?? 0,
    },
  };
}

const day = (value: string | undefined) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : undefined;
/** Promotion when the box is ticked: whole days in Algiers time (start 00:00, end 23:59). */
function promotionOf(values: OfferValues) {
  if (values.promo !== 'yes') return { promotion: null };
  const start = day(values.promoStart);
  const end = day(values.promoEnd);
  return {
    promotion: {
      priceMinor: moneyToMinor(values.promoPrice ?? ''),
      startsAt: start ? `${start}T00:00:00+01:00` : undefined,
      endsAt: end ? `${end}T23:59:59+01:00` : undefined,
    },
  };
}

export function parseOfferValues(values: OfferValues) {
  return CreateOfferInputSchema.safeParse({
    productId: values.productId,
    priceMinor: moneyToMinor(values.price),
    availableQuantity: integer(values.quantity),
    handlingDays: integer(values.handlingDays),
    deliveryFeeMinor: moneyToMinor(values.deliveryFee),
    ...preorderOf(values),
    ...promotionOf(values),
    ...(values.variantId ? { variantId: values.variantId } : {}),
  });
}
export function parseOfferUpdate(values: OfferValues, version: string) {
  return UpdateOfferInputSchema.safeParse({
    expectedVersion: /^\d{1,10}$/.test(version) ? Number(version) : undefined,
    priceMinor: moneyToMinor(values.price),
    availableQuantity: integer(values.quantity),
    handlingDays: integer(values.handlingDays),
    ...preorderOf(values),
    ...promotionOf(values),
  });
}
