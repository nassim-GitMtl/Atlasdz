import type { Metadata } from 'next';
import { requestedPreorderDepositMinor } from '@atlas/contracts';
import { localeOf } from '@/lib/page-meta';
import { PromoPrice } from '@/components/promo-price';
import { ProductPhoto } from '@/components/product-photo';
import { SponsoredProducts } from '@/components/sponsored';
import { getSponsoredProducts } from '@/lib/catalog-api';
import Link from 'next/link';
import { headers } from 'next/headers';
import { guestCart, readGuestCart } from '@/lib/guest-cart';
import { preorderCopy, preorderText } from '@/lib/preorder';
import { customerCheckoutEnabled } from '@/lib/customer-security';
import { liveCheckoutEnabled, orderText } from '@/lib/orders-copy';
import { SiteChrome } from '@/components/site-chrome';
import { Fennou } from '@/components/fennou';
import { CartQuantityForm, CustomerSessionForm } from '@/components/cart-forms';
import { CartApiError, customerToken, getCart } from '@/lib/cart-api';
import { cartCopy } from '@/lib/cart-copy';
import { formatMoney } from '@/lib/catalog-view';
import { packLabel } from '@/lib/packs';
import { cartSavings } from '@/lib/promotions';
import {
  localizedHref,
  type SearchParams,
  resolveLocale,
  contentLocale,
  lang,
  withVariant,
} from '@/lib/i18n';

type CartLine = NonNullable<Awaited<ReturnType<typeof getCart>>>['items'][number];

/** One block per seller, as each seller ships and is paid separately. */
function sellerGroups(lines: readonly CartLine[]) {
  const groups = new Map<
    string,
    {
      key: string;
      seller: NonNullable<CartLine['offer']>['seller'] | undefined;
      lines: CartLine[];
      subtotalMinor: number;
    }
  >();
  for (const line of lines) {
    const seller = line.offer?.seller;
    const key = seller?.id ?? 'unavailable';
    const group = groups.get(key) ?? { key, seller, lines: [], subtotalMinor: 0 };
    group.lines.push(line);
    if (line.offer && line.state === 'AVAILABLE')
      group.subtotalMinor += line.lineSubtotalMinor ?? 0;
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    depositMinor: requestedPreorderDepositMinor(
      group.lines.map((line) => ({
        lineSubtotalMinor: line.lineSubtotalMinor,
        preorder: line.offer?.preorder,
      })),
    ),
  }));
}

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const locale = await localeOf(searchParams);
  return { title: lang(locale, 'Panier', 'السلة', 'Cart'), robots: { index: false } };
}

export default async function CartPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const t = cartCopy[locale];
  const token = await customerToken();
  const checkout = customerCheckoutEnabled(process.env, (await headers()).get('host'));
  // Signed-out shoppers have a cookie cart; the email is asked at checkout.
  const result = token
    ? await getCart(token)
        .then((cart) => ({ cart, error: undefined }))
        .catch((error: unknown) => ({ cart: undefined, error }))
    : await guestCart(await readGuestCart())
        .then((cart) => ({ cart, error: undefined }))
        .catch((error: unknown) => ({ cart: undefined, error }));
  const sponsored = result.cart ? await getSponsoredProducts('CART') : [];
  // What the running promotions save on this cart (owner, 2026-12-23).
  const saved = result.cart ? cartSavings(result.cart.items) : 0;
  return (
    <SiteChrome locale={locale} pathname="/cart" searchParams={params}>
      <section className="page-container cart-page">
        <div className="cart-heading">
          <h1>{t.title}</h1>
          {token && <CustomerSessionForm locale={locale} logout />}
        </div>
        {typeof params.reordered === 'string' && /^\d{1,3}$/.test(params.reordered) && (
          <p className="notice success" role="status">
            {lang(
              locale,
              `${params.reordered} article(s) de votre commande remis dans le panier, aux prix et stocks d’aujourd’hui.`,
              `أُعيد ${params.reordered} منتج من طلبك إلى السلة بأسعار ومخزون اليوم.`,
              `${params.reordered} item(s) from your order put back in the cart, at today's prices and stock.`,
            )}
          </p>
        )}
        {result.cart ? (
          <>
            <p className="cart-notice">{t.note}</p>
            {result.cart.items.length === 0 ? (
              <div className="cart-empty">
                <Fennou variant="empty-cart" size={144} />
                <h2>{t.empty}</h2>
                <Link className="button button--primary" href={localizedHref('/search', locale)}>
                  {t.browse}
                </Link>
              </div>
            ) : (
              <div className="cart-layout">
                <div className="cart-lines">
                  {sellerGroups(result.cart.items).map((group) => (
                    <section className="seller-cart-group" key={group.key}>
                      <h2>
                        {group.seller ? (
                          <>
                            {t.soldBy}{' '}
                            <Link href={localizedHref(`/store/${group.seller.slug}`, locale)}>
                              {group.seller.name}
                            </Link>
                          </>
                        ) : (
                          t.unavailableLine
                        )}
                      </h2>
                      {group.lines.map((line) => (
                        <article className="cart-line" key={line.offerId}>
                          {line.product && (
                            <ProductPhoto
                              src={line.product.imageUrl}
                              alt=""
                              width={100}
                              height={100}
                            />
                          )}
                          <div className="cart-line-body">
                            {line.lineSubtotalMinor !== null && line.state === 'AVAILABLE' && (
                              <strong className="cart-line__total">
                                <bdi>{formatMoney(line.lineSubtotalMinor, locale)}</bdi>
                              </strong>
                            )}
                            <h3>
                              {line.product ? (
                                <Link
                                  href={localizedHref(
                                    `/product/${line.product.slug}`,
                                    locale,
                                    line.offer?.variantLabel
                                      ? { option: line.offer.variantId }
                                      : {},
                                  )}
                                >
                                  {withVariant(
                                    line.product.title[contentLocale(locale)],
                                    line.offer?.variantLabel,
                                  )}
                                </Link>
                              ) : (
                                t.unavailableLine
                              )}
                            </h3>
                            {line.offer && (
                              <>
                                {line.packSize > 1 ? (
                                  // A pack (owner, 2026-12-21): its own price, no promotion.
                                  <p>
                                    <strong className="pack-badge">
                                      {packLabel(line.packSize, locale)}
                                    </strong>{' '}
                                    {line.itemPriceMinor !== null && (
                                      <bdi>{formatMoney(line.itemPriceMinor, locale)}</bdi>
                                    )}
                                  </p>
                                ) : (
                                  <p>
                                    {t.price}:{' '}
                                    <bdi>{formatMoney(line.offer.priceMinor, locale)}</bdi>{' '}
                                    <PromoPrice
                                      priceMinor={line.offer.priceMinor}
                                      regularPriceMinor={line.offer.regularPriceMinor}
                                      endsAt={line.offer.promotionEndsAt}
                                      locale={locale}
                                    />
                                  </p>
                                )}
                              </>
                            )}
                            {line.offer?.preorder && (
                              <p className="preorder-note">
                                <strong className="preorder-badge">
                                  {preorderCopy[locale].badge}
                                </strong>{' '}
                                {preorderText(line.offer.preorder, locale)}
                              </p>
                            )}
                            {line.state !== 'AVAILABLE' && (
                              <p className="cart-feedback" role="status">
                                {line.state === 'UNAVAILABLE' ? t.unavailableLine : t.insufficient}
                              </p>
                            )}
                            <CartQuantityForm
                              key={`${line.offerId}:${result.cart.version}`}
                              line={line}
                              version={result.cart.version}
                              locale={locale}
                            />
                          </div>
                        </article>
                      ))}
                      {group.seller && (
                        <div className="seller-cart-subtotal">
                          <p>
                            <span>{t.sellerSubtotal}</span>
                            <strong>
                              <bdi>{formatMoney(group.subtotalMinor, locale)}</bdi>
                            </strong>
                          </p>
                          {(() => {
                            if (!group.lines.some((line) => !!line.offer?.preorder)) return null;
                            return (
                              <p>
                                <span>
                                  {lang(
                                    locale,
                                    'Acompte à verser avant acceptation',
                                    'العربون المطلوب قبل القبول',
                                    'Deposit required before acceptance',
                                  )}
                                </span>
                                <strong>
                                  {group.depositMinor === null
                                    ? lang(
                                        locale,
                                        'À confirmer avec la boutique',
                                        'يُؤكَّد مع المتجر',
                                        'Confirm with the shop',
                                      )
                                    : formatMoney(group.depositMinor, locale)}
                                </strong>
                              </p>
                            );
                          })()}
                          {(() => {
                            // The shop's automatic discount, applied at checkout without a code.
                            const discount = group.lines.find((line) => line.offer?.autoDiscount)
                              ?.offer?.autoDiscount;
                            if (!discount) return null;
                            const reached = group.subtotalMinor >= discount.minSubtotalMinor;
                            const amount = Math.floor(
                              (group.subtotalMinor * discount.percentOff) / 100,
                            );
                            return (
                              <p className="seller-cart-discount">
                                <span>
                                  {lang(
                                    locale,
                                    `Remise automatique −${discount.percentOff} %`,
                                    `تخفيض تلقائي −${discount.percentOff} ٪`,
                                    `Automatic discount −${discount.percentOff}%`,
                                  )}
                                </span>
                                <strong>
                                  {reached ? (
                                    <bdi>−{formatMoney(amount, locale)}</bdi>
                                  ) : (
                                    lang(
                                      locale,
                                      `dès ${formatMoney(discount.minSubtotalMinor, locale)}`,
                                      `ابتداءً من ${formatMoney(discount.minSubtotalMinor, locale)}`,
                                      `from ${formatMoney(discount.minSubtotalMinor, locale)}`,
                                    )
                                  )}
                                </strong>
                              </p>
                            );
                          })()}
                          {(() => {
                            // The shop's free shipping « dès X DA » (owner, 2026-12-12).
                            const free = group.lines.find((line) => line.offer?.freeShipping)?.offer
                              ?.freeShipping;
                            if (!free) return null;
                            const missing = free.minSubtotalMinor - group.subtotalMinor;
                            // How far along, for the bar (owner, 2026-12-23).
                            const done =
                              free.minSubtotalMinor > 0
                                ? Math.min(
                                    100,
                                    Math.round((group.subtotalMinor / free.minSubtotalMinor) * 100),
                                  )
                                : 100;
                            return (
                              <p className="seller-cart-free">
                                <span
                                  className="seller-cart-free__bar"
                                  role="progressbar"
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={done}
                                  aria-label={lang(
                                    locale,
                                    'Livraison gratuite',
                                    'التوصيل المجاني',
                                    'Free shipping',
                                  )}
                                >
                                  <span style={{ width: `${done}%` }} />
                                </span>
                                {missing <= 0
                                  ? free.modes === 'DESK'
                                    ? lang(
                                        locale,
                                        'Livraison gratuite au bureau ; à domicile, payez la différence',
                                        'توصيل مجاني في المكتب؛ وإلى المنزل ادفع الفرق',
                                        'Free at the office; at home, pay the difference',
                                      )
                                    : lang(
                                        locale,
                                        'Livraison gratuite chez cette boutique',
                                        'توصيل مجاني لدى هذا المتجر',
                                        'Free shipping at this shop',
                                      )
                                  : lang(
                                      locale,
                                      `Plus que ${formatMoney(missing, locale)} pour la livraison gratuite`,
                                      `بقي ${formatMoney(missing, locale)} للتوصيل المجاني`,
                                      `${formatMoney(missing, locale)} more for free shipping`,
                                    )}
                                {free.someWilayas
                                  ? lang(
                                      locale,
                                      ' (certaines wilayas)',
                                      ' (بعض الولايات)',
                                      ' (some wilayas)',
                                    )
                                  : ''}
                              </p>
                            );
                          })()}
                          <p className="seller-cart-shipping">{t.sellerShipping}</p>
                        </div>
                      )}
                    </section>
                  ))}
                </div>
                <aside className="cart-summary">
                  <h2>{t.subtotal}</h2>
                  <strong>
                    <bdi>{formatMoney(result.cart.availableSubtotalMinor, locale)}</bdi>
                  </strong>
                  {saved > 0 && (
                    <p className="cart-saving">
                      {lang(locale, 'Vous économisez', 'أنت توفّر', 'You save')}{' '}
                      <bdi>{formatMoney(saved, locale)}</bdi>{' '}
                      {lang(locale, 'grâce aux promotions', 'بفضل العروض', 'with promotions')}
                    </p>
                  )}
                  <p>{t.shipping}</p>
                  <p className="cart-notice">
                    {checkout ? orderText(locale, liveCheckoutEnabled()).notice : t.boundary}
                  </p>
                  {checkout && result.cart.items.every((line) => line.state === 'AVAILABLE') && (
                    // Checkout is one page: delivery place, name and phone, then the order.
                    <Link
                      className="button button--primary cart-summary__order"
                      href={localizedHref('/checkout', locale)}
                    >
                      {orderText(locale, liveCheckoutEnabled()).checkoutTitle}
                    </Link>
                  )}
                </aside>
                {/* Phones (approved 2026-12-17): total and « Commander » stay at hand. */}
                {checkout && result.cart.items.every((line) => line.state === 'AVAILABLE') && (
                  <div className="phone-buy-bar phone-buy-bar--cart">
                    <strong>
                      <bdi>{formatMoney(result.cart.availableSubtotalMinor, locale)}</bdi>
                    </strong>
                    <Link className="phone-buy-bar__cta" href={localizedHref('/checkout', locale)}>
                      {orderText(locale, liveCheckoutEnabled()).checkoutTitle}
                    </Link>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="cart-empty" role="status">
            <p>
              {result.error instanceof CartApiError && result.error.code === 'auth'
                ? t.auth
                : t.unavailable}
            </p>
            {result.error instanceof CartApiError && result.error.code === 'auth' ? (
              <Link className="button button--primary" href={localizedHref('/login', locale)}>
                {t.login}
              </Link>
            ) : (
              <a className="button button--secondary" href={localizedHref('/cart', locale)}>
                {t.retry}
              </a>
            )}
          </div>
        )}
        <SponsoredProducts
          items={sponsored.filter(
            (item) => !result.cart?.items.some((line) => line.product?.slug === item.product.slug),
          )}
          locale={locale}
          title={lang(
            locale,
            'Vous aimerez aussi · sponsorisés',
            'قد يعجبك أيضًا · مموّل',
            'You may also like · sponsored',
          )}
        />
      </section>
    </SiteChrome>
  );
}

/** Contact and commune of the customer's most recent order that has them. */
