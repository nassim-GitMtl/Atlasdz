import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Promotion } from '@atlas/contracts';
import {
  AutoRenewToggle,
  CancelPromotionButton,
  PromoteForm,
  RenewButton,
} from '@/components/billing-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getSellerBilling, listOfferProducts, listOffers } from '@/lib/api';
import {
  href,
  intlLocale,
  lang,
  localeFrom,
  localized,
  money,
  withVariant,
  type Locale,
  type SearchParams,
} from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const PLACES = {
  SEARCH: ['Recherche', 'البحث', 'Search'],
  CATEGORY: ['Catégorie', 'الفئة', 'Category'],
  HOME: ['Accueil', 'الرئيسية', 'Home page'],
  SHOP: ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
  PRODUCT: ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
  CART: ['Panier', 'السلة', 'Cart'],
  BANNER: ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
} as const;
const STATES = {
  REQUESTED: ['À valider', 'قيد المراجعة', 'Waiting', 'wait'],
  SCHEDULED: ['Prévue', 'مبرمج', 'Planned', 'wait'],
  ACTIVE: ['En cours', 'جارٍ', 'Running', 'good'],
  ENDED: ['Terminée', 'انتهى', 'Ended', 'plain'],
  REJECTED: ['Refusée', 'مرفوض', 'Refused', 'bad'],
  CANCELLED: ['Annulée', 'أُلغي', 'Cancelled', 'plain'],
} as const;
/** Why shoppers don't see it now, said to the seller with what to do. */
const HIDDEN = {
  NO_STOCK: [
    'Aucun produit en stock : votre boutique n’apparaît plus. Ajoutez du stock pour réapparaître.',
    'لا يوجد منتج متوفر: متجرك لم يعد يظهر. أضف مخزونًا ليظهر من جديد.',
    'No product in stock: your shop is not shown. Add stock to show again.',
  ],
  PRODUCT_UNAVAILABLE: [
    'Produit épuisé ou retiré : il n’apparaît plus. Ajoutez du stock pour réapparaître.',
    'المنتج نافد أو مسحوب: لم يعد يظهر. أضف مخزونًا ليظهر من جديد.',
    'Product sold out or removed: it is not shown. Add stock to show again.',
  ],
  SHOP_PAUSED: [
    'Boutique en pause (relevé impayé) : rien n’est montré jusqu’au paiement.',
    'المتجر متوقف (كشف غير مدفوع): لا يظهر شيء حتى الدفع.',
    'Shop paused (unpaid statement): nothing is shown until it is paid.',
  ],
  SHOP_HOLIDAY: [
    'Boutique en congé : rien n’est montré jusqu’à votre retour.',
    'المتجر في عطلة: لا يظهر شيء حتى عودتك.',
    'Shop on holiday: nothing is shown until you are back.',
  ],
  SHOP_NOT_APPROVED: [
    'Boutique non validée : rien n’est montré.',
    'المتجر غير مقبول: لا يظهر شيء.',
    'Shop not approved: nothing is shown.',
  ],
} as const;

const pick = (locale: Locale, words: readonly [string, string, string, ...string[]]) =>
  lang(locale, words[0], words[1], words[2]);

/** "Mettre en avant" (approved canvas EDjqPJg5qiN7FN6SWesqmN). */
export default async function Promote({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await Promise.all([
    getSellerBilling(token),
    listOffers(token),
    listOfferProducts(token),
  ])
    .then(([billing, offers, products]) => ({
      billing,
      offers: offers.items,
      products: products.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ billing: undefined, offers: [], products: [], error }));
  const b = result.billing;
  // Only live offers in stock can be promoted.
  const promotable = result.offers
    .filter((o) => o.status === 'APPROVED' && o.availableQuantity > 0)
    .map((o) => {
      const product = result.products.find((p) => p.id === o.productId);
      return {
        id: o.id,
        title: withVariant(localized(product?.title, locale) ?? o.productId, o.variantLabel),
        category: product ? (localized(product.category.title, locale) ?? '') : '',
        categorySlug: product?.category.slug ?? null,
      };
    });
  return (
    <Shell locale={locale} currentPath="/promote" signedIn local={local}>
      {!b ? (
        <ServiceState error={result.error} locale={locale} retryPath="/promote" />
      ) : (
        <div className="promote-page">
          <div className="page-heading">
            <div>
              <h1>{lang(locale, 'Mettre en avant', 'إبراز المنتجات', 'Promote')}</h1>
              <p>
                {lang(
                  locale,
                  'Votre produit en tête, marqué « Sponsorisé ». Payé avec votre relevé du mois.',
                  'منتجك في المقدمة، مع إشارة « مموّل ». يُدفع مع كشف الشهر.',
                  'Your product first, marked “Sponsored”. Paid with your monthly statement.',
                )}
              </p>
            </div>
          </div>
          <div className="promote-grid">
            <PromoteForm
              locale={locale}
              offers={promotable}
              // This shop's prices per unit (own terms and discount applied by staff).
              prices={
                Object.fromEntries(
                  b.terms.places.map((place) => [place.kind, place.effectiveMinor]),
                ) as Record<(typeof b.terms.places)[number]['kind'], number>
              }
              allowed={
                Object.fromEntries(
                  b.terms.places.map((place) => [place.kind, place.allowed]),
                ) as Record<(typeof b.terms.places)[number]['kind'], boolean>
              }
              capacity={b.capacity}
              taken={b.taken}
              packDiscountBps={b.settings.packDiscountBps}
              // Staff approve every promotion (2026-12-10).
              autoStart={false}
              today={new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(
                new Date(),
              )}
              freeAvailable={b.freePromotionAvailable}
            />
            <section className="panel panel--pad" aria-labelledby="running">
              <h2 id="running">
                {lang(locale, 'Vos mises en avant', 'إبرازاتك', 'Your promotions')}
              </h2>
              {b.promotions.length === 0 ? (
                <p className="muted">
                  {lang(locale, 'Aucune pour l’instant.', 'لا شيء بعد.', 'None yet.')}
                </p>
              ) : (
                <ul className="plain-list promote-list">
                  {b.promotions.map((p) => (
                    <PromotionCard key={p.promotionId} p={p} locale={locale} />
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}

/** One promotion: where, when, results (orders credited from sponsored clicks) and actions. */
function PromotionCard({ p, locale }: { readonly p: Promotion; readonly locale: Locale }) {
  const state = STATES[p.status];
  const day = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short' })
      : '';
  const when =
    p.status === 'SCHEDULED' || (p.status === 'REQUESTED' && p.startsOn)
      ? lang(locale, `Début le ${p.startsOn}`, `يبدأ ${p.startsOn}`, `Starts ${p.startsOn}`)
      : p.startsAt
        ? `${day(p.startsAt)} → ${day(p.endsAt)}`
        : `${p.days} ${lang(locale, 'jours', 'أيام', 'days')}`;
  const paused = p.status === 'ACTIVE' && p.pausedAt !== null;
  const hidden = (p.status === 'ACTIVE' || p.status === 'SCHEDULED') && p.notShownReason;
  const perOrder = p.orders > 0 ? money(Math.round(p.priceMinor / p.orders), locale) : '—';
  return (
    <li className="promote-card">
      <div className="promote-card__head">
        <div>
          <span className="promote-kind">
            {pick(locale, PLACES[p.kind])}
            {p.packId && ' · Pack'}
          </span>
          <strong>{p.productTitle ?? pick(locale, PLACES.SHOP)}</strong>
          <small>
            {when} ·{' '}
            {p.priceMinor === 0
              ? lang(locale, 'offerte', 'مجانية', 'free')
              : money(p.priceMinor, locale)}
            {p.autoRenew &&
              ` · ${lang(locale, 'renouvellement auto', 'تجديد تلقائي', 'auto-renew')}`}
            {p.reason && ` · ${p.reason}`}
          </small>
        </div>
        <span className={`badge badge--${paused ? 'wait' : state[3]}`}>
          {paused ? lang(locale, 'En pause', 'متوقف', 'Paused') : pick(locale, state)}
        </span>
      </div>
      {p.status !== 'REQUESTED' && p.status !== 'SCHEDULED' && (
        <dl className="promote-results">
          <div>
            <dt>{lang(locale, 'Vues', 'مشاهدات', 'Views')}</dt>
            <dd>{p.views}</dd>
          </div>
          <div>
            <dt>{lang(locale, 'Clics', 'نقرات', 'Clicks')}</dt>
            <dd>{p.clicks}</dd>
          </div>
          <div>
            <dt>{lang(locale, 'Commandes', 'طلبات', 'Orders')}</dt>
            <dd>{p.orders}</dd>
          </div>
          <div>
            <dt>{lang(locale, 'Ventes', 'مبيعات', 'Sales')}</dt>
            <dd>{money(p.salesMinor, locale)}</dd>
          </div>
          <div>
            <dt>{lang(locale, 'Coût / commande', 'التكلفة / طلب', 'Cost / order')}</dt>
            <dd>{perOrder}</dd>
          </div>
        </dl>
      )}
      {hidden && (
        <p className="promote-warn" role="status">
          {pick(locale, HIDDEN[hidden])}
          {paused &&
            ` ${lang(locale, 'Vos jours sont en pause.', 'أيامك متوقفة.', 'Your days are paused.')}`}
        </p>
      )}
      <div className="promote-actions">
        {(p.status === 'REQUESTED' || p.status === 'SCHEDULED') && (
          <CancelPromotionButton locale={locale} promotionId={p.promotionId} />
        )}
        {(p.status === 'REQUESTED' || p.status === 'SCHEDULED' || p.status === 'ACTIVE') && (
          <AutoRenewToggle locale={locale} promotionId={p.promotionId} on={p.autoRenew} />
        )}
        {(p.status === 'ENDED' || p.status === 'REJECTED' || p.status === 'CANCELLED') && (
          <RenewButton locale={locale} promotionId={p.promotionId} />
        )}
      </div>
    </li>
  );
}
