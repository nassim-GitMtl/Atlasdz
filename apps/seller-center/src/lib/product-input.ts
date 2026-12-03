import {
  PRODUCT_SPEC_KEYS,
  VARIANT_KINDS,
  SubmitProductInputSchema,
  ReviewProductInputSchema,
  type ProductSpecKey,
} from '@atlas/contracts';
import { moneyToMinor } from './offer-input.ts';

/** Form field holding one characteristic, e.g. `spec_brand`. */
export const specField = (key: ProductSpecKey) => `spec_${key}` as const;

export const emptyProductValues = {
  selling: '',
  price: '',
  quantity: '0',
  handlingDays: '2',
  requestId: '',
  revisionOfSubmissionId: '',
  categoryId: '',
  titleFr: '',
  titleAr: '',
  descriptionFr: '',
  descriptionAr: '',
  titleEn: '',
  descriptionEn: '',
  /** '' (no options), 'size', 'color' or 'style'. */
  variantKind: '',
  /** Option values separated by commas or new lines: "S, M, L". */
  variantLabels: '',
  ...(Object.fromEntries(PRODUCT_SPEC_KEYS.map((key) => [specField(key), ''])) as Record<
    ReturnType<typeof specField>,
    string
  >),
};
export type ProductValues = typeof emptyProductValues;
export function parseProductValues(values: ProductValues) {
  return SubmitProductInputSchema.safeParse({
    ...(values.selling === 'yes'
      ? {
          initialOffer: {
            priceMinor: moneyToMinor(values.price),
            availableQuantity: /^\d{1,7}$/.test(values.quantity.trim())
              ? Number(values.quantity)
              : undefined,
            handlingDays: /^\d{1,2}$/.test(values.handlingDays.trim())
              ? Number(values.handlingDays)
              : undefined,
          },
        }
      : {}),
    requestId: values.requestId,
    ...(values.revisionOfSubmissionId
      ? { revisionOfSubmissionId: values.revisionOfSubmissionId }
      : {}),
    categoryId: values.categoryId,
    // English is optional: empty fields are left out and English pages show French.
    title: {
      fr: values.titleFr,
      ar: values.titleAr,
      ...(values.titleEn.trim() ? { en: values.titleEn } : {}),
    },
    description: {
      fr: values.descriptionFr,
      ar: values.descriptionAr,
      ...(values.descriptionEn.trim() ? { en: values.descriptionEn } : {}),
    },
    // Empty characteristics are left out: only what the seller states is published.
    specs: PRODUCT_SPEC_KEYS.flatMap((key) => {
      const value = values[specField(key)].trim();
      return value ? [{ key, value }] : [];
    }),
    ...((VARIANT_KINDS as readonly string[]).includes(values.variantKind)
      ? { variants: { kind: values.variantKind, labels: splitOptions(values.variantLabels) } }
      : {}),
  });
}
/** "S, M,  L" or one per line → ['S', 'M', 'L'] (empty entries dropped). */
export const splitOptions = (text: string) =>
  text
    .split(/[,\n]/)
    .map((label) => label.trim())
    .filter(Boolean);
export function parseProductReview(form: FormData) {
  const version = String(form.get('version') ?? '');
  return ReviewProductInputSchema.safeParse({
    decision: form.get('decision'),
    expectedVersion: /^\d{1,10}$/.test(version) ? Number(version) : undefined,
    ...(form.get('decision') === 'REJECTED' ? { reason: form.get('reason') } : {}),
  });
}
