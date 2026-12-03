import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { CancelPromotionButton, PromoteForm } from '@/components/billing-forms';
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
} as const;
const STATES = {
  REQUESTED: ['À valider', 'قيد المراجعة', 'Waiting', 'wait'],
  ACTIVE: ['En cours', 'جارٍ', 'Running', 'good'],
  ENDED: ['Terminée', 'انتهى', 'Ended', 'plain'],
  REJECTED: ['Refusée', 'مرفوض', 'Refused', 'bad'],
  CANCELLED: ['Annulée', 'أُلغي', 'Cancelled', 'plain'],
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
              prices={{
                SEARCH: b.settings.searchDayMinor,
                CATEGORY: b.settings.categoryDayMinor,
                HOME: b.settings.homeDayMinor,
                SHOP: b.settings.featuredWeekMinor,
              }}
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
                  {b.promotions.map((p) => {
                    const state = STATES[p.status];
                    return (
                      <li key={p.promotionId}>
                        <span>
                          <strong>{p.productTitle ?? pick(locale, PLACES.SHOP)}</strong> ·{' '}
                          {pick(locale, PLACES[p.kind])}
                          <small>
                            {p.days} {lang(locale, 'jours', 'أيام', 'days')} ·{' '}
                            {money(p.priceMinor, locale)}
                            {p.endsAt &&
                              ` · ${lang(locale, 'jusqu’au', 'حتى', 'until')} ${new Date(p.endsAt).toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short', timeZone: 'Africa/Algiers' })}`}
                            {p.status !== 'REQUESTED' &&
                              ` · ${p.views} ${lang(locale, 'vues', 'مشاهدة', 'views')} · ${p.clicks} ${lang(locale, 'clics', 'نقرة', 'clicks')}`}
                            {p.reason && ` · ${p.reason}`}
                          </small>
                        </span>
                        <span className="promote-state">
                          <span className={`badge badge--${state[3]}`}>{pick(locale, state)}</span>
                          {p.status === 'REQUESTED' && (
                            <CancelPromotionButton locale={locale} promotionId={p.promotionId} />
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}
