import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { Photo } from '@/components/photo';
import { ProductCard, SummaryCard } from '@/components/product-card';
import { SponsoredRow } from '@/components/sponsored-row';
import { useSponsored } from '@/lib/sponsored';
import { byEndingSoon } from '@/lib/promotion';
import { PreorderPayment } from '@/components/preorder-payment';
import { CartDestination } from '@/components/cart-destination';
import {
  cartDeliveryKey,
  cartDeliveryTotal,
  homeFeeMinor,
  sellerCartGroups,
} from '@/lib/cart-delivery';
import { cartDeliveryCopy } from '@/lib/cart-delivery-copy';
import { useDeliveryFees } from '@/lib/use-delivery-fees';
import { Badge, Button, Card, Empty, LoadState, Notice, Screen, text } from '@/components/ui';
import { api, errorCode } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { imageUri } from '@/lib/config';
import { formatDeliveryDays, formatMoney, localized } from '@/lib/format';
import { buildGuestCart } from '@/lib/guest-cart';
import { useI18n } from '@/lib/i18n';
import { useCurrentProducts, useLibrary } from '@/lib/library';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors, radius } from '@/lib/theme';
import type { CartLine, CatalogProduct, CatalogProductList, CustomerCart } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { PreorderNote } from '@/components/preorder-note';
import { preorderSpan } from '@/lib/preorder';
import { withPack, withVariant } from '@/lib/collections';
import { say } from '@/lib/notification-copy';
import { cartSavings } from '@/lib/promo-list';

export default function CartScreen() {
  const { t, locale } = useI18n();
  const deliveryCopy = cartDeliveryCopy[locale];
  // The last commune is chosen again (owner, 2026-12-18): this phone's, else the account's.
  const library = useLibrary();
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const destinationId = picked === undefined ? (library.delivery?.destinationId ?? null) : picked;
  const setDestinationId = (id: string | null) => {
    setPicked(id);
    if (id !== null)
      library.rememberDelivery({
        destinationId: id,
        wilayaId: null,
        mode: library.delivery?.mode ?? 'HOME',
      });
  };
  const [refreshKey, setRefreshKey] = useState(0);
  const session = useSession();
  const badge = useCart();
  const signedIn = session.status === 'signedIn';
  const cart = useRequest(
    signedIn ? 'cart' : null,
    async () => (await badge.mergeGuest()) ?? session.request<CustomerCart>('/api/v1/cart'),
  );
  // Signed out: the phone's cart, priced from the live catalogue (no account needed to shop).
  const lines = badge.guestLines;
  const slugs = [...new Set(lines.map((line) => line.slug))].sort();
  const products = useRequest(signedIn ? null : `guest-products:${slugs.join(',')}`, async () => {
    const found = await Promise.all(
      slugs.map(
        async (slug) =>
          [
            slug,
            await api<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`).catch(
              () => null,
            ),
          ] as const,
      ),
    );
    return new Map(found);
  });
  const source = signedIn ? cart : products;
  const reload = source.reload;
  useFocusEffect(
    useCallback(() => {
      setRefreshKey((value) => value + 1);
      void reload();
    }, [reload]),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // The new quantity shows at once and a removed line goes at once, until the cart comes back
  // from the server (owner, 2026-12-23). One change at a time: the cart has a version.
  const [shown, setShown] = useState<{ readonly offerId: string; readonly quantity: number }>();
  const quantityOf = (line: CartLine) =>
    shown?.offerId === line.offerId ? shown.quantity : line.quantity;

  async function setQuantity(line: CartLine, quantity: number) {
    if (!signedIn) {
      badge.setGuestQuantity(line.offerId, quantity);
      return;
    }
    if (!cart.data || busy !== null) return;
    setBusy(line.offerId);
    setShown({ offerId: line.offerId, quantity });
    setFailure(null);
    try {
      await session.request(`/api/v1/cart/items/${line.offerId}`, {
        method: 'PUT',
        body: { quantity, expectedVersion: cart.data.version },
      });
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      await reload();
      await badge.refresh();
      setShown(undefined);
      setBusy(null);
    }
  }

  const data = signedIn
    ? cart.data
    : products.data
      ? buildGuestCart(lines, products.data)
      : undefined;
  const groups = sellerCartGroups(data?.items ?? []);
  const saved = cartSavings(data?.items ?? []);
  const fees = useDeliveryFees(
    destinationId,
    groups.flatMap((group) => (group.seller ? [group.id] : [])),
    cartDeliveryKey(data?.items ?? []),
    refreshKey,
  );
  const totalMinor = cartDeliveryTotal(groups, fees.items);
  // « Ajoutez au même colis » (owner, 2026-12-23, canvas 69273oBfTGCMtyCpHvBjFY): other
  // products of each shop in the cart, since a shop sends its order as one parcel.
  const shopSlugs = groups.flatMap((group) => (group.seller ? [group.seller.slug] : []));
  const inCart = new Set(
    (data?.items ?? []).flatMap((line) => (line.product ? [line.product.slug] : [])),
  );
  const shopMore = useRequest(
    shopSlugs.length ? `cart-shop-more:${shopSlugs.join(',')}` : null,
    async () =>
      new Map(
        await Promise.all(
          shopSlugs.map(
            async (slug) =>
              [
                slug,
                await api<CatalogProductList>(
                  `/api/v1/catalog/products?seller=${encodeURIComponent(slug)}&limit=8`,
                )
                  .then((list) => list.items)
                  .catch(() => [] as CatalogProduct[]),
              ] as const,
          ),
        ),
      ),
  );
  // An empty cart shows the running deals and the products seen lately (owner, 2026-12-23).
  const empty = !!data && data.items.length === 0;
  const promos = useRequest(empty ? 'promotions' : null, () =>
    api<CatalogProductList>('/api/v1/catalog/products?promo=true&limit=12'),
  );
  const deals = byEndingSoon(promos.data?.items ?? []);
  const recent = useCurrentProducts(empty ? library.recent : []);
  const sponsored = useSponsored('CART', undefined, !!data);
  const valid = groups.length > 0 && groups.every((group) => group.valid);
  // Without a commune, the checkout asks for it; with one, its delivery must be known.
  const ready =
    valid &&
    !busy &&
    !source.loading &&
    !source.error &&
    (!destinationId || (totalMinor !== null && !fees.loading && !fees.error));
  const itemsMinor = groups.reduce((sum, group) => sum + group.subtotalMinor, 0);
  function order() {
    if (!ready || !data) return;
    if (destinationId && !fees.isFresh()) {
      fees.reload();
      return;
    }
    // Pre-order items: checkout asks the buyer to accept the widest delivery window.
    const span = preorderSpan(data.items.map((line) => ({ preorder: line.offer?.preorder })));
    const query = new URLSearchParams(destinationId ? { destinationId } : {});
    if (span) {
      query.set('preorderMin', String(span.min));
      query.set('preorderMax', String(span.max));
    }
    router.push(`/checkout?${query}`);
  }
  return (
    <Screen
      direction={locale === 'ar' ? 'rtl' : 'ltr'}
      refreshing={source.loading && !!data}
      onRefresh={() => {
        fees.reload();
        void reload();
      }}
      footer={
        // Always in view (owner, 2026-12-23): the total, what is saved, and « Commander ».
        data && data.items.length > 0 ? (
          <View style={styles.orderBar}>
            <View style={styles.orderText}>
              <Text style={styles.orderLabel} numberOfLines={1}>
                {totalMinor !== null
                  ? say(locale, [
                      'Total, livraison comprise',
                      'المجموع مع التوصيل',
                      'Total with delivery',
                    ])
                  : say(locale, ['Articles', 'المنتجات', 'Items'])}
              </Text>
              <Text style={styles.orderTotal} numberOfLines={1} adjustsFontSizeToFit>
                {formatMoney(totalMinor ?? itemsMinor, locale)}
              </Text>
              {saved > 0 ? (
                <Text style={styles.orderSaved} numberOfLines={1} adjustsFontSizeToFit>
                  {say(locale, [
                    `Vous économisez ${formatMoney(saved, locale)}`,
                    `توفّر ${formatMoney(saved, locale)}`,
                    `You save ${formatMoney(saved, locale)}`,
                  ])}
                </Text>
              ) : null}
            </View>
            <View style={styles.orderButton}>
              <Button
                variant="strong"
                label={t.cart.checkout}
                disabled={!ready}
                busy={fees.loading && !!destinationId}
                onPress={order}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      <LoadState
        loading={source.loading && !data}
        error={source.error}
        onRetry={() => void reload()}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {data && data.items.length === 0 ? (
        <Empty
          fennou="empty-cart"
          text={t.cart.empty}
          action={
            <Button
              label={t.cart.browse}
              variant="secondary"
              onPress={() => router.navigate('/')}
            />
          }
        />
      ) : null}
      {empty && deals.length > 0 ? (
        <>
          <Text style={text.heading}>
            {say(locale, ['Promotions du moment', 'عروض اللحظة', 'Deals right now'])}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
          >
            {deals.map((item) => (
              <ProductCard key={item.id} product={item} compact />
            ))}
          </ScrollView>
        </>
      ) : null}
      {empty && recent.items && recent.items.length > 0 ? (
        <>
          <Text style={text.heading}>{t.home.recent}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
          >
            {recent.items.map((item) => (
              <SummaryCard key={item.slug} item={item} compact />
            ))}
          </ScrollView>
        </>
      ) : null}
      {data && data.items.length > 0 && (
        <Card>
          <Text style={text.heading}>{deliveryCopy.title}</Text>
          <CartDestination value={destinationId} onChange={setDestinationId} />
          {!destinationId && <Text style={text.muted}>{deliveryCopy.choose}</Text>}
          <LoadState loading={fees.loading} onRetry={fees.reload} />
          {fees.error && <Notice tone="error">{deliveryCopy.unavailable}</Notice>}
          {destinationId && (
            <Button
              label={deliveryCopy.refresh}
              variant="secondary"
              busy={fees.loading}
              onPress={fees.reload}
            />
          )}
        </Card>
      )}
      {groups.map((group) => {
        const fee = fees.items?.find((item) => item.sellerId === group.id);
        const homeFee = homeFeeMinor(fee, group.subtotalMinor);
        return (
          <Card key={group.id}>
            <Text style={text.heading}>
              {group.seller ? `${deliveryCopy.seller} ${group.seller.name}` : t.cart.unavailable}
            </Text>
            {group.items
              .filter((line) => quantityOf(line) > 0)
              .map((line) => (
                <View style={styles.groupLine} key={line.offerId}>
                  <View style={styles.line}>
                    {line.product ? (
                      <Photo uri={imageUri(line.product.imageUrl, 'small')} style={styles.thumb} />
                    ) : null}
                    <View style={styles.lineBody}>
                      <Text style={text.body} numberOfLines={2}>
                        {line.product
                          ? withPack(
                              withVariant(
                                localized(line.product.title, locale),
                                line.offer?.variantLabel,
                              ),
                              line.packSize,
                              locale,
                            )
                          : '—'}
                      </Text>
                      {line.offer ? <Text style={text.muted}>{line.offer.seller.name}</Text> : null}
                      {line.lineSubtotalMinor !== null ? (
                        <View style={styles.linePrice}>
                          <Text style={[text.price, struck(line) !== null && styles.promoPrice]}>
                            {formatMoney(line.lineSubtotalMinor, locale)}
                          </Text>
                          {struck(line) !== null ? (
                            <Text style={styles.struck}>
                              {formatMoney(struck(line) as number, locale)}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                      {line.offer?.preorder ? (
                        <PreorderNote preorder={line.offer.preorder} />
                      ) : null}
                      {line.state === 'UNAVAILABLE' ? (
                        <Badge label={t.cart.unavailable} tone="bad" />
                      ) : null}
                      {line.state === 'INSUFFICIENT_STOCK' ? (
                        <Badge label={t.cart.insufficient} tone="wait" />
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.controls}>
                    <Stepper
                      label={t.cart.decrease}
                      icon="remove"
                      disabled={false}
                      held={busy !== null}
                      onPress={() => void setQuantity(line, quantityOf(line) - 1)}
                    />
                    <Text style={styles.quantity} accessibilityLiveRegion="polite">
                      {quantityOf(line)}
                    </Text>
                    <Stepper
                      label={t.cart.increase}
                      icon="add"
                      disabled={
                        quantityOf(line) >=
                        Math.min(
                          99,
                          line.offer && !line.offer.preorder
                            ? Math.floor(line.offer.availableQuantity / line.packSize)
                            : 99,
                        )
                      }
                      held={busy !== null}
                      onPress={() => void setQuantity(line, quantityOf(line) + 1)}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void setQuantity(line, 0)}
                      disabled={busy !== null}
                      style={styles.remove}
                      hitSlop={8}
                    >
                      <Text style={text.link}>{t.cart.remove}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            {(() => {
              const more = group.seller
                ? (shopMore.data?.get(group.seller.slug) ?? [])
                    .filter((product) => !inCart.has(product.slug))
                    .slice(0, 6)
                : [];
              return more.length > 0 ? (
                <View style={styles.more}>
                  <Text style={styles.moreTitle}>
                    {say(locale, [
                      'Ajoutez au même colis',
                      'أضف إلى نفس الطرد',
                      'Add to the same parcel',
                    ])}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.rail}
                  >
                    {more.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        compact
                        quick
                        // The cart is on screen: the line appears above, no popup.
                        onAdded={() => {
                          if (signedIn) void reload();
                        }}
                      />
                    ))}
                  </ScrollView>
                </View>
              ) : null;
            })()}
            <View style={styles.total}>
              <Text style={text.muted}>{t.cart.subtotal}</Text>
              <Text style={text.body}>{formatMoney(group.subtotalMinor, locale)}</Text>
            </View>
            <View style={styles.total}>
              <Text style={text.muted}>{deliveryCopy.shipping}</Text>
              <Text style={text.body}>
                {homeFee !== null
                  ? homeFee === 0
                    ? say(locale, ['Gratuite', 'مجاني', 'Free'])
                    : formatMoney(homeFee, locale)
                  : fee?.available === false
                    ? deliveryCopy.invalid
                    : deliveryCopy.unknown}
              </Text>
            </View>
            {fee?.available && fee.deliveryDays ? (
              <View style={styles.total}>
                <Text style={text.muted}>{deliveryCopy.days}</Text>
                <Text style={text.body}>{formatDeliveryDays(fee.deliveryDays, locale)}</Text>
              </View>
            ) : null}
            {fee?.available === false && <Notice tone="error">{deliveryCopy.unsupported}</Notice>}
            {group.valid && homeFee !== null && (
              <View style={styles.total}>
                <Text style={text.body}>{deliveryCopy.payable}</Text>
                <Text style={text.price}>{formatMoney(group.subtotalMinor + homeFee, locale)}</Text>
              </View>
            )}
            {group.hasPreorder && (
              <PreorderPayment
                subtotalMinor={group.subtotalMinor}
                shippingFeeMinor={homeFee}
                depositMinor={group.depositMinor}
              />
            )}
          </Card>
        );
      })}
      {data && data.items.length > 0 ? (
        <Card>
          {saved > 0 ? (
            <Text style={styles.saving}>
              {say(locale, [
                `Vous économisez ${formatMoney(saved, locale)} grâce aux promotions`,
                `توفّر ${formatMoney(saved, locale)} بفضل العروض`,
                `You save ${formatMoney(saved, locale)} with promotions`,
              ])}
            </Text>
          ) : null}
          <View style={styles.total}>
            <Text style={text.heading}>
              {groups.some((group) => group.hasPreorder)
                ? t.preorder.orderTotal
                : deliveryCopy.total}
            </Text>
            <Text testID="cart-estimated-total" style={text.price}>
              {totalMinor === null ? deliveryCopy.unknown : formatMoney(totalMinor, locale)}
            </Text>
          </View>
          <Text style={text.muted}>
            {groups.some((group) => group.hasPreorder)
              ? t.preorder.paymentHelp
              : deliveryCopy.estimate}
          </Text>
          {!valid && <Notice tone="error">{deliveryCopy.incomplete}</Notice>}
        </Card>
      ) : null}
      {/* The shops' paid promotions (owner, 2026-12-23), after the order button. */}
      <SponsoredRow items={sponsored} />
    </Screen>
  );
}

function Stepper({
  label,
  icon,
  disabled,
  held = false,
  onPress,
}: {
  readonly label: string;
  readonly icon: 'add' | 'remove';
  readonly disabled: boolean;
  /** Waiting for a change to be saved: not pressable, but keeps its look (the screen already shows it). */
  readonly held?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || held }}
      disabled={disabled || held}
      onPress={onPress}
      style={[styles.stepper, disabled && { opacity: 0.4 }]}
    >
      <Ionicons name={icon} size={22} color={colors.olive} />
    </Pressable>
  );
}

/** The line's price before the promotion (single pieces on promotion only), else null. */
function struck(line: CartLine): number | null {
  const regular = line.offer?.regularPriceMinor;
  if (line.packSize !== 1 || !regular || line.itemPriceMinor === null) return null;
  return regular > line.itemPriceMinor ? regular * line.quantity : null;
}

const styles = StyleSheet.create({
  orderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  orderText: { flex: 1, gap: 1 },
  orderLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  orderTotal: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: colors.ink },
  orderSaved: { fontSize: 13, fontWeight: '800', color: colors.success },
  orderButton: { minWidth: 150 },
  rail: { gap: 12, paddingVertical: 2 },
  more: {
    gap: 8,
    paddingTop: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingBottom: 12,
  },
  moreTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  linePrice: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  promoPrice: { color: '#b00d33' },
  struck: { color: colors.muted, fontSize: 13, textDecorationLine: 'line-through' },
  saving: { color: '#146c2e', fontWeight: '700', fontSize: 15 },
  groupLine: { gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  line: { flexDirection: 'row', gap: 12 },
  thumb: { width: 76, height: 76, borderRadius: radius, backgroundColor: colors.soft },
  lineBody: { flex: 1, gap: 4 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantity: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  remove: { marginStart: 'auto' },
  total: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
