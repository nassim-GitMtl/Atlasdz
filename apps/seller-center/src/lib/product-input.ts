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
  /** « Aidez-moi »: 'yes' when the team should write the description. */
  helpRequested: '',
  /** Price and stock per option: JSON [{ label, price, quantity }] (owner, 2026-12-11). */
  optionOffers: '',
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
            ...optionOffers(values),
          },
        }
      : {}),
    requestId: values.requestId,
    ...(values.revisionOfSubmissionId
      ? { revisionOfSubmissionId: values.revisionOfSubmissionId }
      : {}),
    categoryId: values.categoryId,
    // One language is enough (owner, 2026-12-11): empty fields are left out.
    title: present({ fr: values.titleFr, ar: values.titleAr, en: values.titleEn }),
    description: present({
      fr: values.descriptionFr,
      ar: values.descriptionAr,
      en: values.descriptionEn,
    }),
    ...(values.helpRequested === 'yes' ? { helpRequested: true } : {}),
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
/** Only the languages written in. */
const present = (texts: Record<'fr' | 'ar' | 'en', string>) =>
  Object.fromEntries(Object.entries(texts).filter(([, text]) => text.trim() !== ''));
/** The options' own prices and stocks, when the seller changed some. */
function optionOffers(values: ProductValues) {
  if (!values.optionOffers.trim()) return {};
  try {
    const rows = JSON.parse(values.optionOffers) as {
      label: string;
      price: string;
      quantity: string;
    }[];
    const labels = splitOptions(values.variantLabels);
    const options = rows
      .filter((row) => labels.includes(row.label))
      .map((row) => ({
        label: row.label,
        priceMinor: moneyToMinor(row.price),
        availableQuantity: /^\d{1,7}$/.test(row.quantity.trim()) ? Number(row.quantity) : undefined,
      }));
    return options.length ? { options } : {};
  } catch {
    return {};
  }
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
    ...(form.get('decision') === 'APPROVED' ? teamTexts(form) : {}),
  });
}
/** Texts the team wrote while approving (« Aidez-moi », a language left out). */
function teamTexts(form: FormData) {
  const texts = Object.fromEntries(
    (['titleFr', 'titleAr', 'descriptionFr', 'descriptionAr'] as const)
      .map((key) => [key, String(form.get(`team_${key}`) ?? '').trim()] as const)
      .filter(([, value]) => value !== ''),
  );
  return Object.keys(texts).length ? { texts } : {};
}
