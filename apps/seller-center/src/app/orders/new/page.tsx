import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { ShopOrderForm } from '@/components/shop-order-form';
import {
  listDeliveryDestinations,
  listDeliveryRates,
  listOfferProducts,
  listOffers,
} from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';
import { deliveryPlaces, orderOffers } from '@/lib/shop-order';

/** « Nouvelle commande » (owner, 2026-12-22): a sale the shop received outside the site. */
export default async function NewShopOrder({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await Promise.all([
    listOffers(token),
    listOfferProducts(token),
    listDeliveryDestinations(token),
    listDeliveryRates(token),
  ])
    .then(([offers, products, destinations, rates]) => ({
      offers: orderOffers(offers.items, products.items, locale),
      places: deliveryPlaces(destinations.items, rates.items, locale),
      error: undefined,
    }))
    .catch((error: unknown) => ({ offers: [], places: [], error }));
  return (
    <Shell locale={locale} currentPath="/orders" signedIn local={local}>
      <Link href={href('/orders', locale)}>← {lang(locale, 'Commandes', 'الطلبات', 'Orders')}</Link>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Nouvelle commande', 'طلب جديد', 'New order')}</h1>
          <p>
            {lang(
              locale,
              'Pour une vente par téléphone, WhatsApp, Instagram ou en boutique. Elle est acceptée tout de suite et suit le même parcours que les autres.',
              'لبيع عبر الهاتف أو واتساب أو إنستغرام أو في المحل. يُقبل فورًا ويتبع نفس مسار الطلبات الأخرى.',
              'For a sale by phone, WhatsApp, Instagram or in the shop. It is accepted at once and follows the same steps as the others.',
            )}
          </p>
        </div>
      </div>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/orders/new" />
      ) : result.places.length === 0 ? (
        <p className="notice">
          {lang(
            locale,
            'Ajoutez d’abord vos tarifs de livraison : une commande a besoin d’une commune livrée.',
            'أضف أولًا أسعار التوصيل: يحتاج الطلب إلى بلدية تقوم بالتوصيل إليها.',
            'Add your delivery rates first: an order needs a commune you deliver to.',
          )}{' '}
          <Link href={href('/delivery', locale)}>
            {lang(locale, 'Livraison', 'التوصيل', 'Delivery')}
          </Link>
        </p>
      ) : result.offers.length === 0 ? (
        <p className="notice">
          {lang(
            locale,
            'Aucun produit en vente pour l’instant.',
            'لا توجد منتجات معروضة للبيع حاليًا.',
            'No products on sale yet.',
          )}
        </p>
      ) : (
        <ShopOrderForm locale={locale} offers={result.offers} places={result.places} />
      )}
    </Shell>
  );
}
