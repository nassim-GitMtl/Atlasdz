import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { PromoteForm } from '@/components/promote-form';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listOfferProducts, listOffers } from '@/lib/api';
import { href, lang, localeFrom, localized, type SearchParams, withVariant } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/**
 * « Mettre en promo » (owner, 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v): the shop's live
 * offers, the ones chosen in the list already ticked.
 */
export default async function PromoteOffers({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await Promise.all([listOffers(token), listOfferProducts(token)])
    .then(([offers, products]) => ({
      offers: offers.items,
      products: products.items,
      error: undefined,
    }))
    .catch((error: unknown) => ({ offers: [], products: [], error }));
  const ids = typeof params.ids === 'string' ? params.ids.split(',').slice(0, 100) : [];
  // Only live offers can be on sale for shoppers.
  const live = result.offers.filter((offer) => offer.status === 'APPROVED');
  const offers = live.map((offer) => {
    const product = result.products.find((item) => item.id === offer.productId);
    return {
      id: offer.id,
      version: offer.rowVersion,
      title: withVariant(localized(product?.title, locale) ?? offer.productId, offer.variantLabel),
      imageUrl: product?.imageUrl ?? null,
      priceMinor: offer.priceMinor,
      promo:
        offer.promotion && Date.parse(offer.promotion.endsAt) > Date.now()
          ? { priceMinor: offer.promotion.priceMinor, endsAt: offer.promotion.endsAt }
          : null,
      packsOnly: offer.sellsUnit === false,
    };
  });
  return (
    <Shell locale={locale} currentPath="/promotions" signedIn local={local}>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/promotions" />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <span className="eyebrow">{lang(locale, 'Offres', 'العروض', 'Offers')}</span>
              <h1>{lang(locale, 'Mettre en promo', 'وضع تخفيض', 'Put on sale')}</h1>
              <p>
                {lang(
                  locale,
                  'Vos produits en promo s’affichent avec le badge rouge et la vraie date de fin sur l’accueil, la page Promotions, la fiche produit et l’app.',
                  'تظهر منتجاتك المخفّضة بالشارة الحمراء وتاريخ الانتهاء الحقيقي في الرئيسية وصفحة العروض وصفحة المنتج والتطبيق.',
                  'Your products on sale show the red badge and the real end date on the home page, the Deals page, the product page and the app.',
                )}
              </p>
            </div>
            <Link className="button secondary" href={href('/offers', locale)}>
              {lang(locale, 'Retour aux offres', 'العودة إلى العروض', 'Back to offers')}
            </Link>
          </div>
          {offers.length === 0 ? (
            <p className="notice">
              {lang(
                locale,
                'Aucune offre en ligne pour le moment : une promotion se met sur une offre en ligne.',
                'لا توجد عروض منشورة حالياً: التخفيض يكون على عرض منشور.',
                'No live offers yet: a sale goes on a live offer.',
              )}
            </p>
          ) : (
            <PromoteForm locale={locale} offers={offers} preselected={ids} />
          )}
        </>
      )}
    </Shell>
  );
}
