import { readOnly } from '@/lib/cart-choice';
import { requestedPreorderDepositMinor } from '@atlas/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { OrderForm } from '@/components/order-forms';
import { OrderError } from '@/components/order-summary';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken, getCart } from '@/lib/cart-api';
import { getCoverage, getDestinations } from '@/lib/catalog-api';
import { COMMUNE_COOKIE, readCommune } from '@/lib/commune-cookie';
import { customerCheckoutEnabled } from '@/lib/customer-security';
import { guestCart, readGuestCart } from '@/lib/guest-cart';
import { cartSavings } from '@/lib/promotions';
import {
  lang,
  localizedHref,
  resolveLocale,
  text,
  withPack,
  withVariant,
  type SearchParams,
} from '@/lib/i18n';
import { getDeliveryHistory, listAddresses, listOrders } from '@/lib/orders-api';
import { liveCheckoutEnabled, orderText } from '@/lib/orders-copy';
import { preorderSpan } from '@/lib/preorder';

/**
 * The buyer's last delivery details, offered again (always editable): the account's last
 * address with its delivery way (owner, 2026-12-18), else the last order's.
 */
async function lastDelivery(token: string) {
  const saved = (await listAddresses(token).catch(() => null))?.items[0];
  if (saved)
    return {
      contact: { recipientName: saved.recipientName, phone: saved.phone },
      destinationId: saved.destinationId,
      wilayaId: saved.wilayaId ?? 'test',
      mode: saved.deliveryMode,
    };
  const recent = (await listOrders(token, 1)).items[0];
  const contact = recent?.quote.deliveryContact;
  const destination = recent?.quote.destination;
  if (!contact || !destination) return null;
  return { contact, destinationId: destination.id, wilayaId: destination.wilaya?.id ?? 'test' };
}

/**
 * One-page checkout: the delivery place (already chosen on the site), name and phone, and the
 * order with its total and the button that places it, side by side. No separate review step.
 */
export default async function CheckoutPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const t = orderText(locale, liveCheckoutEnabled());
  if (!customerCheckoutEnabled(process.env, (await headers()).get('host')))
    redirect(localizedHref('/cart', locale));
  const token = await customerToken();
  const cart = await (token ? getCart(token) : readGuestCart().then(guestCart)).catch(() => null);
  // Only these products (« Acheter », or the ticked ones); the rest stays in the cart.
  const only = readOnly(typeof params.only === 'string' ? params.only : undefined);
  const wanted = (cart?.items ?? []).filter((line) => !only || only.includes(line.offerId));
  const lines = wanted.filter((line) => line.state === 'AVAILABLE' && line.offer);
  // Nothing to order (or something changed): the cart explains it.
  if (!cart || lines.length === 0 || lines.length !== wanted.length)
    redirect(localizedHref('/cart', locale));
  const sellers = [
    ...new Map(
      lines.flatMap((line) =>
        line.offer
          ? [
              [
                line.offer.seller.id,
                {
                  id: line.offer.seller.id,
                  name: line.offer.seller.name,
                  // This shop's items, for its free shipping « dès X DA » (2026-12-12).
                  subtotalMinor: lines
                    .filter((other) => other.offer?.seller.id === line.offer?.seller.id)
                    .reduce((sum, other) => sum + (other.lineSubtotalMinor ?? 0), 0),
                  depositMinor: requestedPreorderDepositMinor(
                    lines
                      .filter((other) => other.offer?.seller.id === line.offer?.seller.id)
                      .map((other) => ({
                        lineSubtotalMinor: other.lineSubtotalMinor,
                        preorder: other.offer?.preorder,
                      })),
                  ),
                },
              ] as const,
            ]
          : [],
      ),
    ).values(),
  ];
  const destinations = await Promise.all([
    getDestinations(),
    getCoverage(sellers.slice(0, 20).map((seller) => seller.id)),
  ])
    .then(([items, coverage]) => ({
      // Only communes where every seller of the cart delivers.
      items: items.filter((item) =>
        coverage.every((seller) => seller.destinationIds.includes(item.id)),
      ),
      error: undefined,
    }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const previous = token ? await lastDelivery(token).catch(() => null) : null;
  // 2 refused parcels in 90 days (2026-12-20): the shop will call before sending.
  const history = token ? await getDeliveryHistory(token).catch(() => null) : null;
  const saved = readCommune((await cookies()).get(COMMUNE_COOKIE)?.value);
  const chosen = destinations.items?.find((item) => item.id === saved?.id);
  return (
    <SiteChrome locale={locale} pathname="/checkout" searchParams={params}>
      <section className="page-container checkout-page">
        <h1>{t.checkoutTitle}</h1>
        {history?.confirmByPhone && !history.codBlocked && (
          <p className="cart-notice" role="note">
            {lang(
              locale,
              'ℹ La boutique vous appellera pour confirmer cette commande avant de l’envoyer.',
              'ℹ سيتصل بك المتجر لتأكيد هذا الطلب قبل إرساله.',
              'ℹ The shop will call you to confirm this order before sending it.',
            )}
          </p>
        )}
        {destinations.items ? (
          <OrderForm
            live={liveCheckoutEnabled()}
            kind="quote"
            version={cart.version}
            only={only?.join(',')}
            locale={locale}
            destinations={destinations.items}
            guest={!token}
            initial={
              previous && destinations.items.some((item) => item.id === previous.destinationId)
                ? previous
                : null
            }
            place={chosen?.wilaya ? { destinationId: chosen.id, wilayaId: chosen.wilaya.id } : null}
            sellers={sellers}
            preorder={preorderSpan(lines.map((line) => ({ preorder: line.offer?.preorder })))}
            summary={{
              depositMinor: sellers.some((seller) => seller.depositMinor === null)
                ? null
                : sellers.reduce((sum, seller) => sum + (seller.depositMinor ?? 0), 0),
              lines: lines.map((line) => ({
                key: line.offerId,
                name: line.product
                  ? withPack(
                      withVariant(text(line.product.title, locale), line.offer?.variantLabel),
                      line.packSize,
                      locale,
                    )
                  : '',
                sellerName: line.offer?.seller.name ?? '',
                quantity: line.quantity,
                lineMinor: line.lineSubtotalMinor ?? 0,
                imageUrl: line.product?.imageUrl ?? null,
              })),
              subtotalMinor: lines.reduce((sum, line) => sum + (line.lineSubtotalMinor ?? 0), 0),
              savedMinor: cartSavings(lines),
            }}
          />
        ) : (
          <OrderError error={destinations.error} locale={locale} path="/checkout" />
        )}
      </section>
    </SiteChrome>
  );
}
