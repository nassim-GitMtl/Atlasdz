import type { Locale } from './types';

/**
 * « Demander une importation » as a questionnaire (owner, 2026-12-23, canvas
 * MyLWzqzJw6Xp7tYZ67z2hH): five short steps, then one clear message to the import shop, in its
 * Messages as before. Same rules as the site: apps/customer-web/src/lib/import-request.ts.
 */
export const IMPORT_CATEGORIES = [
  'shoes',
  'clothes',
  'phones',
  'beauty',
  'home',
  'auto',
  'kids',
  'other',
] as const;
export type ImportCategory = (typeof IMPORT_CATEGORIES)[number];
export const IMPORT_BUDGETS = ['under10k', '10to20k', '20to40k', 'over40k', 'unknown'] as const;
export type ImportBudget = (typeof IMPORT_BUDGETS)[number];
export const IMPORT_WHEN = ['relaxed', 'month', 'asap'] as const;
export type ImportWhen = (typeof IMPORT_WHEN)[number];
export type ImportMode = 'office' | 'home';
export type ImportDetailKind = 'shoeSize' | 'clothesSize' | 'model' | 'notes';
export const SHOE_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'];
export const CLOTHES_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
/** The five questions; 6 is the summary. */
export type ImportQuestion = 1 | 2 | 3 | 4 | 5;
export type ImportStep = ImportQuestion | 6;
export const IMPORT_QUESTIONS: readonly ImportQuestion[] = [1, 2, 3, 4, 5];
export type ImportProblem =
  | 'product'
  | 'link'
  | 'category'
  | 'quantity'
  | 'detail'
  | 'color'
  | 'budget'
  | 'when'
  | 'place'
  | 'firstName'
  | 'lastName'
  | 'phone';

export interface ImportPlace {
  readonly id: string;
  readonly commune: string;
  readonly wilaya: string;
  readonly code: string;
}

export interface ImportDraft {
  readonly product: string;
  readonly link: string;
  readonly category: ImportCategory | null;
  /** Shoe or clothes size, phone model, or free details, depending on the category. */
  readonly detail: string;
  readonly color: string;
  readonly quantity: number;
  readonly budget: ImportBudget | null;
  readonly when: ImportWhen | null;
  readonly mode: ImportMode;
  readonly place: ImportPlace | null;
  /** Who it is for, as at checkout (owner, 2026-12-23: « need name and phone number as well »). */
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
}

/** Name and phone offered again from the client's last delivery (always editable). */
export interface ImportContact {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
}

export const EMPTY_DRAFT: ImportDraft = {
  product: '',
  link: '',
  category: null,
  detail: '',
  color: '',
  quantity: 1,
  budget: null,
  when: null,
  mode: 'office',
  place: null,
  firstName: '',
  lastName: '',
  phone: '',
};

export const IMPORT_LIMITS = {
  product: 600,
  link: 500,
  detail: 120,
  color: 60,
  name: 59,
  phone: 20,
} as const;
const DRAFT_DAYS = 7;

/** A link as pasted, « https:// » added when missing; '' stays ''; anything else: null. */
export function normalizeLink(input: string): string | null {
  const text = input.trim();
  if (text === '') return '';
  const url = /^https?:\/\//i.test(text)
    ? text
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(text)
      ? `https://${text}`
      : null;
  if (url === null || url.length > IMPORT_LIMITS.link) return null;
  return /^https?:\/\/[^\s/?#]+\.[^\s/?#]+[^\s]*$/i.test(url) ? url : null;
}

/**
 * An Algerian mobile as the shop dials it: 05, 06 or 07 then 8 digits (the checkout's rule);
 * spaces, dashes and +213 / 00213 accepted. Null for anything else.
 */
export function importPhone(input: string): string | null {
  let digits = input.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('213')) digits = `0${digits.slice(3)}`;
  return /^0[5-7][0-9]{8}$/.test(digits) ? digits : null;
}

const nameOk = (name: string) => {
  const length = name.trim().length;
  return length >= 2 && length <= IMPORT_LIMITS.name;
};

export function detailKind(category: ImportCategory | null): ImportDetailKind {
  if (category === 'shoes') return 'shoeSize';
  if (category === 'clothes') return 'clothesSize';
  return category === 'phones' ? 'model' : 'notes';
}

/** What keeps a question from being answered, or null. */
export function stepProblem(draft: ImportDraft, step: ImportQuestion): ImportProblem | null {
  if (step === 1) {
    const length = draft.product.trim().length;
    if (length < 3 || length > IMPORT_LIMITS.product) return 'product';
    return normalizeLink(draft.link) === null ? 'link' : null;
  }
  if (step === 2) return draft.category === null ? 'category' : null;
  if (step === 3) {
    const { quantity } = draft;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return 'quantity';
    if (draft.detail.trim().length > IMPORT_LIMITS.detail) return 'detail';
    return draft.color.trim().length > IMPORT_LIMITS.color ? 'color' : null;
  }
  if (step === 4) return draft.budget === null ? 'budget' : draft.when === null ? 'when' : null;
  if (draft.place === null) return 'place';
  if (!nameOk(draft.firstName)) return 'firstName';
  if (!nameOk(draft.lastName)) return 'lastName';
  return importPhone(draft.phone) === null ? 'phone' : null;
}

/** The first question left to answer, or null when the request can be sent. */
export function firstOpenQuestion(draft: ImportDraft): ImportQuestion | null {
  return IMPORT_QUESTIONS.find((step) => stepProblem(draft, step) !== null) ?? null;
}

const pick = (locale: Locale, [fr, ar, en]: readonly [string, string, string]) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

const CATEGORY: Record<ImportCategory, readonly [string, string, string]> = {
  shoes: ['Chaussures', 'أحذية', 'Shoes'],
  clothes: ['Vêtements', 'ملابس', 'Clothes'],
  phones: ['Téléphones et accessoires', 'هواتف وإكسسوارات', 'Phones and accessories'],
  beauty: ['Beauté', 'تجميل', 'Beauty'],
  home: ['Maison', 'المنزل', 'Home'],
  auto: ['Auto et moto', 'سيارات ودراجات نارية', 'Car and motorbike'],
  kids: ['Enfants', 'أطفال', 'Kids'],
  other: ['Autre', 'أخرى', 'Other'],
};
const BUDGET: Record<ImportBudget, readonly [string, string, string]> = {
  under10k: ['Moins de 10 000 DA', 'أقل من 10 000 دج', 'Under 10,000 DA'],
  '10to20k': ['10 000 à 20 000 DA', 'من 10 000 إلى 20 000 دج', '10,000 to 20,000 DA'],
  '20to40k': ['20 000 à 40 000 DA', 'من 20 000 إلى 40 000 دج', '20,000 to 40,000 DA'],
  over40k: ['Plus de 40 000 DA', 'أكثر من 40 000 دج', 'Over 40,000 DA'],
  unknown: ['Je ne sais pas', 'لا أعرف', 'I don’t know'],
};
const WHEN: Record<ImportWhen, readonly [string, string, string]> = {
  relaxed: ['Pas pressé', 'لست مستعجلًا', 'No rush'],
  month: ['Dans le mois', 'خلال الشهر', 'Within a month'],
  asap: ['Au plus vite', 'في أقرب وقت', 'As soon as possible'],
};
const MODE: Record<ImportMode, readonly [string, string, string]> = {
  office: ['Au bureau du transporteur', 'في مكتب شركة التوصيل', 'At the courier’s office'],
  home: ['À domicile', 'إلى المنزل', 'At home'],
};
const DETAIL: Record<ImportDetailKind, readonly [string, string, string]> = {
  shoeSize: ['Pointure', 'مقاس الحذاء', 'Shoe size'],
  clothesSize: ['Taille', 'المقاس', 'Size'],
  model: ['Modèle et mémoire', 'الطراز وسعة التخزين', 'Model and storage'],
  notes: ['Précisions', 'تفاصيل', 'Details'],
};

export const categoryLabel = (value: ImportCategory, locale: Locale) =>
  pick(locale, CATEGORY[value]);
export const budgetLabel = (value: ImportBudget, locale: Locale) => pick(locale, BUDGET[value]);
export const whenLabel = (value: ImportWhen, locale: Locale) => pick(locale, WHEN[value]);
export const modeLabel = (value: ImportMode, locale: Locale) => pick(locale, MODE[value]);
export const detailLabel = (value: ImportDetailKind, locale: Locale) => pick(locale, DETAIL[value]);
export const placeLabel = (place: ImportPlace) =>
  `${place.commune}, ${place.wilaya}${place.code ? ` (${place.code})` : ''}`;

/** The message the import shop receives in its client messages (at most 2 000 characters). */
export function importRequestMessage(draft: ImportDraft, locale: Locale): string {
  const say = (fr: string, ar: string, en: string) => pick(locale, [fr, ar, en]);
  const link = normalizeLink(draft.link);
  const detail = draft.detail.trim();
  const color = draft.color.trim();
  return [
    say('📦 Demande d’importation', '📦 طلب استيراد', '📦 Import request'),
    `${say('Produit', 'المنتج', 'Product')} : ${draft.product.trim()}`,
    link ? `${say('Lien', 'الرابط', 'Link')} : ${link}` : null,
    draft.category
      ? `${say('Catégorie', 'الفئة', 'Category')} : ${categoryLabel(draft.category, locale)}`
      : null,
    detail ? `${detailLabel(detailKind(draft.category), locale)} : ${detail}` : null,
    color ? `${say('Couleur', 'اللون', 'Colour')} : ${color}` : null,
    `${say('Quantité', 'الكمية', 'Quantity')} : ${draft.quantity}`,
    draft.budget
      ? `${say('Budget', 'الميزانية', 'Budget')} : ${budgetLabel(draft.budget, locale)}`
      : null,
    draft.when ? `${say('Pour quand', 'متى', 'When')} : ${whenLabel(draft.when, locale)}` : null,
    `${say('Livraison', 'التوصيل', 'Delivery')} : ${[
      modeLabel(draft.mode, locale),
      draft.place ? placeLabel(draft.place) : null,
    ]
      .filter(Boolean)
      .join(' · ')}`,
    `${say('Nom', 'الاسم', 'Name')} : ${draft.firstName.trim()} ${draft.lastName.trim()}`,
    `${say('Téléphone', 'الهاتف', 'Phone')} : ${importPhone(draft.phone) ?? draft.phone.trim()}`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/** The draft's shape, answered or not (types and lengths only); null when anything is off. */
function readDraft(raw: unknown): ImportDraft | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  const text = (key: string, max: number) =>
    typeof value[key] === 'string' && (value[key] as string).length <= max
      ? (value[key] as string)
      : null;
  // Drafts saved before the name and phone were asked have none yet.
  const later = (key: string, max: number) => (value[key] === undefined ? '' : text(key, max));
  const product = text('product', IMPORT_LIMITS.product + 50);
  const link = text('link', IMPORT_LIMITS.link + 50);
  const detail = text('detail', IMPORT_LIMITS.detail + 50);
  const color = text('color', IMPORT_LIMITS.color + 50);
  const firstName = later('firstName', IMPORT_LIMITS.name + 50);
  const lastName = later('lastName', IMPORT_LIMITS.name + 50);
  const phone = later('phone', IMPORT_LIMITS.phone + 50);
  const { category, budget, when, mode, quantity, place } = value;
  if (product === null || link === null || detail === null || color === null) return null;
  if (firstName === null || lastName === null || phone === null) return null;
  if (category !== null && !oneOf(IMPORT_CATEGORIES, category)) return null;
  if (budget !== null && !oneOf(IMPORT_BUDGETS, budget)) return null;
  if (when !== null && !oneOf(IMPORT_WHEN, when)) return null;
  if (!oneOf(['office', 'home'] as const, mode) || typeof quantity !== 'number') return null;
  let where: ImportPlace | null = null;
  if (place !== null) {
    if (typeof place !== 'object' || place === undefined) return null;
    const p = place as Record<string, unknown>;
    const ok = (key: string, max: number) =>
      typeof p[key] === 'string' && (p[key] as string).length <= max;
    if (!ok('id', 64) || !ok('commune', 80) || !ok('wilaya', 80) || !ok('code', 3)) return null;
    where = {
      id: p['id'] as string,
      commune: p['commune'] as string,
      wilaya: p['wilaya'] as string,
      code: p['code'] as string,
    };
  }
  return {
    product,
    link,
    category,
    detail,
    color,
    quantity,
    budget,
    when,
    mode,
    place: where,
    firstName,
    lastName,
    phone,
  };
}

/** The server's check: a complete, well-formed request (link completed), or null. */
export function parseDraft(raw: unknown): ImportDraft | null {
  const draft = readDraft(raw);
  const link = draft ? normalizeLink(draft.link) : null;
  if (draft === null || link === null) return null;
  const clean: ImportDraft = {
    ...draft,
    product: draft.product.trim(),
    link,
    detail: draft.detail.trim(),
    color: draft.color.trim(),
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    phone: importPhone(draft.phone) ?? draft.phone,
  };
  return firstOpenQuestion(clean) === null ? clean : null;
}

/** Kept on the phone or in the browser, so signing in half-way never loses the answers. */
export function storeDraft(draft: ImportDraft, step: ImportStep, now: number): string {
  return JSON.stringify({ v: 1, savedAt: now, step, draft });
}

export function restoreDraft(
  raw: string | null,
  now: number,
): { draft: ImportDraft; step: ImportStep } | null {
  if (!raw) return null;
  let value: { savedAt?: unknown; step?: unknown; draft?: unknown };
  try {
    value = JSON.parse(raw) as typeof value;
  } catch {
    return null;
  }
  if (typeof value.savedAt !== 'number' || now - value.savedAt > DRAFT_DAYS * 86_400_000)
    return null;
  const step = value.step;
  if (step !== 1 && step !== 2 && step !== 3 && step !== 4 && step !== 5 && step !== 6) return null;
  const draft = readDraft(value.draft);
  return draft ? { draft, step } : null;
}

/** What was searched starts the request. */
export function draftWithQuery(query: string | undefined): ImportDraft {
  const product = (query ?? '').trim().slice(0, IMPORT_LIMITS.product);
  return product ? { ...EMPTY_DRAFT, product } : EMPTY_DRAFT;
}
