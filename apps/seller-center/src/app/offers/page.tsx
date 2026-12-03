import Link from 'next/link';
import Image from 'next/image';
import { Package, Plus } from '@phosphor-icons/react/dist/ssr';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listOffers, listOfferProducts } from '@/lib/api';
import { sellerAccount } from '@/lib/auth';
import {
  copy,
  href,
  localeFrom,
  money,
  type SearchParams,
  localized,
  lang,
  intlLocale,
  withVariant,
} from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

export default async function Offers({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const t = copy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  // A shop on holiday is reminded here (optional: an outage only hides the reminder).
  const holidayUntil = await sellerAccount(token)
    .then((account) => account.holidayUntil ?? null)
    .catch(() => null);
  const result = await Promise.all([listOffers(token), listOfferProducts(token)])
    .then(([offers, products]) => ({
      offers: offers.items,
      products: products.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ offers: [], products: [], error }));
  const query = typeof params.q === 'string' ? params.q.slice(0, 100).trim() : '';
  const status =
    typeof params.status === 'string' &&
    ['APPROVED', 'PENDING_REVIEW', 'REJECTED', 'SUSPENDED'].includes(params.status)
      ? params.status
      : '';
  const normalizedQuery = query.toLocaleLowerCase();
  const category = typeof params.category === 'string' ? params.category : '';
  const categories = [
    ...new Map(result.products.map((p) => [p.category.slug, p.category])).values(),
  ];
  const shownOffers = result.offers.filter((offer) => {
    const product = result.products.find((item) => item.id === offer.productId);
    const title = withVariant(
      localized(product?.title, locale) ?? offer.productId,
      offer.variantLabel,
    );
    return (
      (!status || offer.status === status) &&
      (!category || product?.category.slug === category) &&
      (!normalizedQuery || title.toLocaleLowerCase().includes(normalizedQuery))
    );
  });
  return (
    <Shell locale={locale} currentPath="/offers" signedIn local={local}>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/offers" />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <span className="eyebrow">{t.workspace}</span>
              <h1>{t.offers}</h1>
              <p>
                {lang(
                  locale,
                  'Gérez vos produits, vos prix et votre stock depuis un seul espace',
                  'إدارة منتجاتك وأسعارك ومخزونك من مكان واحد',
                  'Manage your products, prices and stock in one place',
                )}
              </p>
            </div>
            <div className="heading-actions">
              {result.offers.length > 0 && (
                <Link className="button secondary" href={href('/offers/quick', locale)}>
                  {lang(locale, 'Mise à jour rapide', 'تحديث سريع', 'Quick update')}
                </Link>
              )}
              {result.offers.length > 0 && (
                <a className="button secondary" href="/offers/export" download>
                  {lang(locale, 'Exporter (CSV)', 'تصدير (CSV)', 'Export (CSV)')}
                </a>
              )}
              <Link className="button" href={href('/offers/new', locale)}>
                <Plus aria-hidden="true" size={18} weight="bold" />
                {t.newOffer}
              </Link>
            </div>
          </div>
          {holidayUntil && (
            <p role="status" className="notice">
              {lang(
                locale,
                'Mode congé : vos offres sont masquées jusqu’au ',
                'وضع العطلة: عروضك مخفية حتى ',
                'Holiday mode: your offers are hidden until ',
              )}
              {new Date(holidayUntil).toLocaleDateString(intlLocale(locale), {
                dateStyle: 'long',
                timeZone: 'Africa/Algiers',
              })}
              .{' '}
              <Link href={href('/account', locale)}>
                {lang(locale, 'Rouvrir', 'إعادة الفتح', 'Reopen')}
              </Link>
            </p>
          )}
          {params.created === '1' && (
            <p role="status" className="notice success">
              {t.submitted}
            </p>
          )}
          {params.updated === '1' && (
            <p role="status" className="notice success">
              {t.updatedOffer}
            </p>
          )}
          <div className="stats offer-stats">
            <div className="stat stat--primary">
              <span>{t.total}</span>
              <strong>{result.offers.length}</strong>
            </div>
            <div className="stat stat--good">
              <span>
                <i className="stat-dot" aria-hidden="true" />
                {t.live}
              </span>
              <strong>{result.offers.filter((offer) => offer.status === 'APPROVED').length}</strong>
            </div>
            <div className="stat stat--wait">
              <span>
                <i className="stat-dot" aria-hidden="true" />
                {t.pending}
              </span>
              <strong>
                {result.offers.filter((offer) => offer.status === 'PENDING_REVIEW').length}
              </strong>
            </div>
            <div className="stat stat--bad">
              <span>
                <i className="stat-dot" aria-hidden="true" />
                {lang(locale, 'Stock faible', 'مخزون منخفض', 'Low stock')}
              </span>
              <strong>
                {result.offers.filter((offer) => offer.availableQuantity <= 5).length}
              </strong>
            </div>
            <div className="stat stat--plain">
              <span>
                <i className="stat-dot" aria-hidden="true" />
                {lang(locale, 'Terminées', 'منتهية', 'Ended')}
              </span>
              <strong>
                {
                  result.offers.filter((offer) => ['REJECTED', 'SUSPENDED'].includes(offer.status))
                    .length
                }
              </strong>
            </div>
          </div>
          <section className="offers-panel offer-workspace">
            <form className="offer-toolbar" method="get">
              <input type="hidden" name="lang" value={locale} />
              <label className="sr-only" htmlFor="offer-search">
                {lang(locale, 'Rechercher une offre', 'البحث عن عرض', 'Search offers')}
              </label>
              <input
                id="offer-search"
                name="q"
                type="search"
                maxLength={100}
                defaultValue={query}
                placeholder={lang(
                  locale,
                  'Rechercher un produit ou une variante',
                  'ابحث عن منتج أو خيار',
                  'Search a product or variant',
                )}
              />
              <label className="sr-only" htmlFor="offer-status">
                {lang(locale, 'Statut', 'الحالة', 'Status')}
              </label>
              <select id="offer-status" name="status" defaultValue={status}>
                <option value="">
                  {lang(locale, 'Tous les statuts', 'كل الحالات', 'All statuses')}
                </option>
                <option value="APPROVED">{t.APPROVED}</option>
                <option value="PENDING_REVIEW">{t.PENDING_REVIEW}</option>
                <option value="REJECTED">{t.REJECTED}</option>
                <option value="SUSPENDED">{t.SUSPENDED}</option>
              </select>
              <label className="sr-only" htmlFor="offer-category">
                {lang(locale, 'Catégorie', 'الفئة', 'Category')}
              </label>
              <select id="offer-category" name="category" defaultValue={category}>
                <option value="">
                  {lang(locale, 'Toutes les catégories', 'كل الفئات', 'All categories')}
                </option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {localized(c.title, locale)}
                  </option>
                ))}
              </select>
              <button className="button secondary" type="submit">
                {lang(locale, 'Filtrer', 'تصفية', 'Filter')}
              </button>
              {(query || status || category) && (
                <Link href={href('/offers', locale)}>
                  {lang(locale, 'Réinitialiser', 'إعادة ضبط', 'Reset')}
                </Link>
              )}
            </form>
            {result.offers.length === 0 ? (
              <div className="empty-state">
                <Package className="empty-icon" aria-hidden="true" size={34} />
                <h2>{t.empty}</h2>
                <p>{t.emptyBody}</p>
                <Link className="button" href={href('/offers/new', locale)}>
                  {t.newOffer}
                </Link>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table offer-table">
                  <thead>
                    <tr>
                      <th>
                        {lang(locale, 'Produit / variante', 'المنتج / الخيار', 'Product / variant')}
                      </th>
                      <th>{lang(locale, 'Statut', 'الحالة', 'Status')}</th>
                      <th className="num">{t.price}</th>
                      <th className="num">{t.stock}</th>
                      <th className="num">{t.handling}</th>
                      <th className="end">
                        <span className="sr-only">{lang(locale, 'Action', 'إجراء', 'Action')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownOffers.map((offer) => {
                      const product = result.products.find((item) => item.id === offer.productId);
                      const title = withVariant(
                        localized(product?.title, locale) ?? offer.productId,
                        offer.variantLabel,
                      );
                      return (
                        <tr key={offer.id}>
                          <td>
                            <div className="offer-product">
                              {product?.imageUrl ? (
                                <Image
                                  className="product-thumbnail"
                                  src={product.imageUrl}
                                  alt=""
                                  width={48}
                                  height={48}
                                />
                              ) : (
                                <span className="product-marker" aria-hidden="true">
                                  <Package size={20} />
                                </span>
                              )}
                              <span className="offer-product__copy">
                                <strong>{title}</strong>
                                {product?.category && (
                                  <small>{localized(product.category.title, locale)}</small>
                                )}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`badge ${offer.status === 'APPROVED' ? 'approved' : offer.status === 'REJECTED' ? 'badge--bad' : ''}`}
                            >
                              {t[offer.status]}
                            </span>
                          </td>
                          <td className="num strong">{money(offer.priceMinor, locale)}</td>
                          <td
                            className={`num strong ${offer.availableQuantity <= 5 ? 'stock-low' : ''}`}
                          >
                            {offer.availableQuantity}
                          </td>
                          <td className="num">
                            {offer.handlingDays} {t.days}
                          </td>
                          <td className="end">
                            <Link href={href(`/offers/${offer.id}`, locale)}>{t.editOffer}</Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {shownOffers.length === 0 && (
                  <p className="panel-empty" role="status">
                    {lang(
                      locale,
                      'Aucune offre ne correspond à ces filtres.',
                      'لا توجد عروض مطابقة.',
                      'No offers match these filters.',
                    )}
                  </p>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
