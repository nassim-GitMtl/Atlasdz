import { CatalogSlugSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderError } from '@/components/order-summary';
import { ShopChat } from '@/components/shop-chat';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken } from '@/lib/cart-api';
import { CatalogNotFoundError, getSeller } from '@/lib/catalog-api';
import { lang, localizedHref, resolveLocale, type SearchParams } from '@/lib/i18n';
import { getShopChat, listShopChats, OrderApiError } from '@/lib/orders-api';

/**
 * Writing to a shop before ordering (owner, 2026-12-18): one conversation per shop, opened from
 * the shop or a product page (?product=); opening it marks it read.
 */
export default async function ShopThread({
  params,
  searchParams,
}: {
  readonly params: Promise<{ shopSlug: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ shopSlug }, query] = await Promise.all([params, searchParams]);
  if (!CatalogSlugSchema.safeParse(shopSlug).success) notFound();
  const locale = resolveLocale(query.lang);
  const product =
    typeof query.product === 'string' && CatalogSlugSchema.safeParse(query.product).success
      ? query.product
      : null;
  const seller = await getSeller(shopSlug).catch((error: unknown) => {
    if (error instanceof CatalogNotFoundError) notFound();
    throw error;
  });
  const token = await customerToken();
  const result = token
    ? await listShopChats(token)
        .then(async (list) => {
          const found = list.items.find((item) => item.shop.slug === shopSlug);
          return { thread: found ? await getShopChat(token, found.id) : null, error: undefined };
        })
        .catch((error: unknown) => ({ thread: null, error }))
    : { thread: null, error: new OrderApiError('auth') };
  const path = `/messages/shop/${shopSlug}${product ? `?product=${product}` : ''}`;
  return (
    <SiteChrome locale={locale} pathname="/messages" searchParams={query}>
      <section className="page-container order-page messages-page">
        <Link href={localizedHref('/messages', locale)}>
          ← {lang(locale, 'Messages', 'الرسائل', 'Messages')}
        </Link>
        <h1>{seller.name}</h1>
        <p>
          <Link href={localizedHref(`/store/${shopSlug}`, locale)}>
            {lang(locale, 'Voir la boutique', 'عرض المتجر', 'See the shop')}
          </Link>
          {(product ?? result.thread?.product?.slug) && (
            <>
              {' · '}
              <Link
                href={localizedHref(`/product/${product ?? result.thread?.product?.slug}`, locale)}
              >
                {lang(locale, 'Le produit', 'المنتج', 'The product')}
              </Link>
            </>
          )}
        </p>
        {result.error ? (
          <OrderError error={result.error} locale={locale} path={path} />
        ) : (
          <ShopChat
            thread={result.thread}
            shopSlug={shopSlug}
            shopName={seller.name}
            productSlug={product}
            locale={locale}
          />
        )}
      </section>
    </SiteChrome>
  );
}
