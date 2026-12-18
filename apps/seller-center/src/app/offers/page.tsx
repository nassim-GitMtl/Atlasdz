import Link from 'next/link';
import { Package, Plus } from '@phosphor-icons/react/dist/ssr';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { OfferTable, type OfferRow } from '@/components/offer-table';
import { ServiceState } from '@/components/states';
import { getLowStockThreshold, listOffers, listOfferProducts } from '@/lib/api';
import { lowStockAction } from './low-stock-action';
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

/** Centimes as the dinars a seller types: "1500" or "1500.50". */
const dinars = (minor: number) =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);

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
  // The shop's « stock bas » level (owner, 2026-12-18); 5 if it cannot be read.
  const lowStock = await getLowStockThreshold(token)
    .then((setting) => setting.threshold)
    .catch(() => 5);
  const result = await Promise.all([listOffers(token), listOfferProducts(token)])
    .then(([offers, products]) => ({
      offers: offers.items,
      products: products.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ offers: [], products: [], error }));
  const query = typeof params.q === 'string' ? params.q.slice(0, 100).trim() : '';
  const views = ['all', 'live', 'review', 'low', 'out', 'ended'] as const;
  type View = (typeof views)[number];
  const view: View = views.find((v) => v === params.view) ?? 'all';
  const sort = params.sort === 'stock' || params.sort === 'price' ? params.sort : 'recent';
  const normalizedQuery = query.toLocaleLowerCase();
  const category = typeof params.category === 'string' ? params.category : '';
  const categories = [
    ...new Map(result.products.map((p) => [p.category.slug, p.category])).values(),
  ];
  const productOf = (offer: (typeof result.offers)[number]) =>
    result.products.find((item) => item.id === offer.productId);
  const titleOf = (offer: (typeof result.offers)[number]) =>
    withVariant(localized(productOf(offer)?.title, locale) ?? offer.productId, offer.variantLabel);
  const ended = (offer: (typeof result.offers)[number]) =>
    offer.status === 'REJECTED' || offer.status === 'SUSPENDED';
  const inView = (offer: (typeof result.offers)[number], v: View) =>
    v === 'all' ||
    (v === 'live' && offer.status === 'APPROVED') ||
    (v === 'review' && offer.status === 'PENDING_REVIEW') ||
    (v === 'low' &&
      !ended(offer) &&
      offer.availableQuantity > 0 &&
      offer.availableQuantity <= Math.max(lowStock, 1)) ||
    (v === 'out' && !ended(offer) && offer.availableQuantity === 0) ||
    (v === 'ended' && ended(offer));
  const shownOffers = result.offers
    .filter(
      (offer) =>
        inView(offer, view) &&
        (!category || productOf(offer)?.category.slug === category) &&
        (!normalizedQuery || titleOf(offer).toLocaleLowerCase().includes(normalizedQuery)),
    )
    .sort((a, b) =>
      sort === 'stock'
        ? a.availableQuantity - b.availableQuantity
        : sort === 'price'
          ? a.priceMinor - b.priceMinor
          : 0,
    );
  const tabs: readonly { view: View; label: string }[] = [
    { view: 'all', label: lang(locale, 'Toutes', 'الكل', 'All') },
    { view: 'live', label: lang(locale, 'En ligne', 'منشورة', 'Live') },
    { view: 'review', label: lang(locale, 'À vérifier', 'قيد المراجعة', 'In review') },
    { view: 'low', label: lang(locale, 'Stock faible', 'مخزون منخفض', 'Low stock') },
    { view: 'out', label: lang(locale, 'Rupture', 'نفدت', 'Out of stock') },
    {
      view: 'ended',
      label: lang(locale, 'Refusées ou suspendues', 'مرفوضة أو موقوفة', 'Refused or paused'),
    },
  ];
  const tabHref = (v: View) =>
    `${href('/offers', locale)}${v === 'all' ? '' : `&view=${v}`}${query ? `&q=${encodeURIComponent(query)}` : ''}${category ? `&category=${encodeURIComponent(category)}` : ''}${sort === 'recent' ? '' : `&sort=${sort}`}`;
  const rows: OfferRow[] = shownOffers.map((offer) => {
    const product = productOf(offer);
    const waiting = offer.waitingCustomers ?? 0;
    return {
      id: offer.id,
      productId: offer.productId,
      title: titleOf(offer),
      detail: product?.category ? (localized(product.category.title, locale) ?? null) : null,
      imageUrl: product?.imageUrl ?? null,
      status: offer.status,
      version: offer.rowVersion,
      price: dinars(offer.priceMinor),
      priceLabel: money(offer.priceMinor, locale),
      stock: offer.availableQuantity,
      handling: `${offer.handlingDays} ${t.days}`,
      editable: !ended(offer),
      notes: [
        offer.promotion
          ? `${lang(locale, 'Promotion', 'تخفيض', 'Sale')} : ${money(offer.promotion.priceMinor, locale)}`
          : null,
        offer.status === 'REJECTED' && offer.rejectionReason
          ? `${lang(locale, 'Refusée', 'مرفوضة', 'Refused')} : ${offer.rejectionReason}`
          : null,
        waiting > 0 && offer.availableQuantity === 0
          ? lang(
              locale,
              `${waiting} client${waiting > 1 ? 's' : ''} attend${waiting > 1 ? 'ent' : ''} le retour en stock`,
              `${waiting} زبون ينتظر عودة المخزون`,
              `${waiting} customer${waiting > 1 ? 's' : ''} waiting for a restock`,
            )
          : null,
      ].filter((note): note is string => note !== null),
    };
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
                  'Prix et stock se modifient directement dans le tableau.',
                  'يُعدَّل السعر والمخزون مباشرة في الجدول.',
                  'Price and stock are edited right in the table.',
                )}
              </p>
            </div>
            <div className="heading-actions">
              {result.offers.length > 0 && (
                <details className="offer-tools">
                  <summary>{lang(locale, 'Outils', 'أدوات', 'Tools')}</summary>
                  <Link className="button secondary" href={href('/offers/quick', locale)}>
                    {lang(locale, 'Mise à jour rapide', 'تحديث سريع', 'Quick update')}
                  </Link>
                  <a className="button secondary" href="/offers/export" download>
                    {lang(locale, 'Exporter (CSV)', 'تصدير (CSV)', 'Export (CSV)')}
                  </a>
                </details>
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
          {params.live === '1' && (
            <p role="status" className="notice success">
              {lang(
                locale,
                'Offre en ligne : les clients la voient déjà.',
                'العرض منشور: يراه الزبائن الآن.',
                'Offer live: customers can already see it.',
              )}
            </p>
          )}
          {params.updated === '1' && (
            <p role="status" className="notice success">
              {t.updatedOffer}
            </p>
          )}
          <nav
            className="offer-tabs"
            aria-label={lang(locale, 'Filtrer les offres', 'تصفية العروض', 'Filter offers')}
          >
            {tabs.map((tab) => (
              <Link
                key={tab.view}
                href={tabHref(tab.view)}
                className={`offer-tab${tab.view === 'low' ? ' offer-tab--warn' : ''}`}
                aria-current={tab.view === view ? 'page' : undefined}
              >
                <span>{tab.label}</span>
                <strong>{result.offers.filter((offer) => inView(offer, tab.view)).length}</strong>
              </Link>
            ))}
          </nav>
          {view === 'low' && (
            <form action={lowStockAction} className="notice">
              <input type="hidden" name="lang" value={locale} />
              <label htmlFor="low-stock-threshold">
                {lang(
                  locale,
                  'M’écrire quand il reste au plus (articles, 0 = jamais) : ',
                  'راسلني عندما يبقى على الأكثر (قطع، 0 = أبدًا): ',
                  'E-mail me when at most this many are left (items, 0 = never): ',
                )}
              </label>
              <input
                id="low-stock-threshold"
                name="threshold"
                type="number"
                inputMode="numeric"
                min={0}
                max={999}
                step={1}
                required
                defaultValue={lowStock}
                style={{ width: '6em' }}
              />{' '}
              <button className="button secondary" type="submit">
                {lang(locale, 'Enregistrer', 'حفظ', 'Save')}
              </button>
              {params.lowStock === 'saved' && (
                <span role="status"> {lang(locale, 'Enregistré.', 'تم الحفظ.', 'Saved.')}</span>
              )}
              {params.lowStock === 'error' && (
                <span role="alert">
                  {' '}
                  {lang(
                    locale,
                    'Non enregistré. Réessayez.',
                    'لم يُحفظ. أعد المحاولة.',
                    'Not saved. Try again.',
                  )}
                </span>
              )}
            </form>
          )}
          <section className="offers-panel offer-workspace">
            <form className="offer-toolbar" method="get">
              <input type="hidden" name="lang" value={locale} />
              {view !== 'all' && <input type="hidden" name="view" value={view} />}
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
              <label className="sr-only" htmlFor="offer-sort">
                {lang(locale, 'Trier', 'ترتيب', 'Sort')}
              </label>
              <select id="offer-sort" name="sort" defaultValue={sort}>
                <option value="recent">{lang(locale, 'Récentes', 'الأحدث', 'Recent')}</option>
                <option value="stock">
                  {lang(locale, 'Stock le plus bas', 'الأقل مخزونًا', 'Lowest stock')}
                </option>
                <option value="price">
                  {lang(locale, 'Prix croissant', 'السعر تصاعديًا', 'Price')}
                </option>
              </select>
              <button className="button secondary" type="submit">
                {lang(locale, 'Filtrer', 'تصفية', 'Filter')}
              </button>
              {(query || category || sort !== 'recent' || view !== 'all') && (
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
            ) : rows.length === 0 ? (
              <p className="panel-empty" role="status">
                {lang(
                  locale,
                  'Aucune offre ne correspond à ces filtres.',
                  'لا توجد عروض مطابقة.',
                  'No offers match these filters.',
                )}
              </p>
            ) : (
              <OfferTable locale={locale} rows={rows} />
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
