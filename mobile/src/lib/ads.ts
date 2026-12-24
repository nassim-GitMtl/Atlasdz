import type { SellerBilling } from './types';

/** « Mettre en avant » in the app: the same places, prices and rules as the Seller Center. */
export type AdPlace = SellerBilling['terms']['places'][number]['kind'];
export type AdKind = AdPlace | 'PACK';
export type AdTerms = Pick<
  SellerBilling,
  'terms' | 'settings' | 'freePromotionAvailable' | 'capacity' | 'taken'
>;
type Words = readonly [fr: string, ar: string, en: string];

/** The pack first (best price), then each place from the most seen. */
export const AD_KINDS: readonly AdKind[] = [
  'PACK',
  'SEARCH',
  'CATEGORY',
  'HOME',
  'PRODUCT',
  'CART',
  'BANNER',
  'SHOP',
];
const PACK: readonly AdPlace[] = ['SEARCH', 'CATEGORY', 'HOME'];

export const AD_NAMES: Record<AdKind, Words> = {
  PACK: ['Pack visibilité', 'باقة الظهور', 'Visibility pack'],
  SEARCH: ['Recherche', 'البحث', 'Search'],
  CATEGORY: ['Catégorie', 'الفئة', 'Category'],
  HOME: ['Accueil', 'الرئيسية', 'Home page'],
  SHOP: ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
  PRODUCT: ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
  CART: ['Panier', 'السلة', 'Cart'],
  BANNER: ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
};
export const AD_HINTS: Record<AdKind, Words> = {
  PACK: [
    'Recherche + Catégorie + Accueil en même temps, à prix réduit',
    'البحث + الفئة + الرئيسية معًا، بسعر مخفّض',
    'Search + Category + Home page together, at a lower price',
  ],
  SEARCH: [
    'En tête des résultats quand on cherche un mot de votre produit',
    'في أعلى النتائج عند البحث عن كلمة من منتجك',
    'At the top of results when people search a word of your product',
  ],
  CATEGORY: ['En tête de sa catégorie', 'في أعلى فئته', 'At the top of its category'],
  HOME: [
    'Tout en haut de l’accueil, marqué « Sponsorisé »',
    'في أعلى الصفحة الرئيسية مع إشارة « مموّل »',
    'At the very top of the home page, marked “Sponsored”',
  ],
  SHOP: [
    'Votre boutique sur l’accueil, avec vos photos',
    'متجرك في الصفحة الرئيسية مع صورك',
    'Your shop on the home page, with your photos',
  ],
  PRODUCT: [
    'Sur les fiches de la même catégorie',
    'على صفحات منتجات الفئة نفسها',
    'On product pages in the same category',
  ],
  CART: [
    'Suggestions sous le panier, sans interrompre la commande',
    'اقتراحات أسفل السلة دون مقاطعة الطلب',
    'Suggestions below the cart, without interrupting checkout',
  ],
  BANNER: [
    'Un texte court, toujours validé par notre équipe',
    'نص قصير يراجعه فريقنا دائمًا',
    'A short headline, always reviewed by our team',
  ],
};

export const byWeek = (kind: AdKind) => kind === 'SHOP' || kind === 'BANNER';
export const adLengths = (kind: AdKind) => (byWeek(kind) ? [7, 14, 28] : [3, 7, 14, 30]);

const price = (ads: AdTerms, kind: AdPlace) =>
  ads.terms.places.find((place) => place.kind === kind)?.effectiveMinor ?? 0;

/** What one day (or one week, for a shop and a banner) costs this shop. */
export const adUnitMinor = (ads: AdTerms, kind: AdKind) =>
  kind === 'PACK'
    ? Math.round(
        (PACK.reduce((sum, place) => sum + price(ads, place), 0) *
          (10_000 - ads.settings.packDiscountBps)) /
          10_000,
      )
    : price(ads, kind);

export function adQuote(ads: AdTerms, kind: AdKind, days: number) {
  const free = ads.freePromotionAvailable && !byWeek(kind) && kind !== 'PACK' && days <= 7;
  const unit = adUnitMinor(ads, kind);
  return { free, totalMinor: free ? 0 : Math.round((byWeek(kind) ? unit / 7 : unit) * days) };
}

/** Places this shop may buy (staff can close some per shop). */
export const adAllowed = (ads: AdTerms, kind: AdKind): boolean =>
  (kind === 'PACK' ? PACK : [kind]).every((name) =>
    ads.terms.places.some((place) => place.kind === name && place.allowed),
  );

/** How many are left now; null: no limit. */
export function freePlaces(ads: AdTerms, kind: AdKind, categorySlug: string | null): number | null {
  if (kind === 'PACK') {
    const left = PACK.map((place) => freePlaces(ads, place, categorySlug)).filter(
      (count): count is number => count !== null,
    );
    return left.length === 0 ? null : Math.min(...left);
  }
  const limit = ads.capacity[kind];
  if (limit === null || limit === undefined) return null;
  const perCategory = kind === 'CATEGORY' || kind === 'PRODUCT' || kind === 'BANNER';
  const count = ads.taken
    .filter((item) => item.kind === kind && (!perCategory || item.categorySlug === categorySlug))
    .reduce((sum, item) => sum + item.count, 0);
  return Math.max(0, limit - count);
}

/** The request for the API, or null while something is missing. */
export function adRequest(
  kind: AdKind,
  draft: {
    readonly offerId: string | null;
    readonly days: number;
    readonly startsOn: string;
    readonly autoRenew: boolean;
    readonly headline: string;
  },
) {
  const headline = draft.headline.trim();
  if (kind !== 'SHOP' && !draft.offerId) return null;
  if (kind === 'BANNER' && (headline.length < 3 || headline.length > 80)) return null;
  return {
    kind,
    days: draft.days,
    ...(kind !== 'SHOP' && draft.offerId ? { offerId: draft.offerId } : {}),
    ...(draft.startsOn ? { startsOn: draft.startsOn } : {}),
    autoRenew: draft.autoRenew,
    ...(kind === 'BANNER' ? { headline } : {}),
  };
}
