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
import { DeliveryBox, type DeliveryWay } from '@/components/delivery-box';
import { useHomeCommune } from '@/components/commune-sheet';
import {
  cartDeliveryKey,
  cartDeliveryTotal,
  sellerCartGroups,
  wayFeeMinor,
  waysFeeMinor,
} from '@/lib/cart-delivery';
import { cartDeliveryCopy } from '@/lib/cart-delivery-copy';
import { useDeliveryFees } from '@/lib/use-delivery-fees';
import { Badge, Button, Empty, LoadState, Notice, Screen, text } from '@/components/ui';
import { api, errorCode } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { chosenLines, onlyParam } from '@/lib/cart-choice';
import { imageUri } from '@/lib/config';
import { formatDeliveryDays, formatMoney, localized } from '@/lib/format';
import { buildGuestCart } from '@/lib/guest-cart';
import { useI18n } from '@/lib/i18n';
import { useCurrentProducts, useLibrary } from '@/lib/library';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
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
  const destinationId = library.delivery?.destinationId ?? null;
  const place = useHomeCommune();
  // Taken away for now (owner, 2026-12-24): they stay in the cart, and every product is chosen
  // again at the next opening of the app.
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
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
  const items = data?.items ?? [];
  // After an order, what was left for later is chosen again.
  if (later.size > 0 && items.length > 0 && items.every((line) => later.has(line.offerId)))
    setLater(new Set());
  const chosen = chosenLines(items, later);
  const chosenIds = new Set(chosen.map((line) => line.offerId));
  const groups = sellerCartGroups(items);
  const ordered = sellerCartGroups(chosen);
  const waiting = items.length - chosen.length;
  const saved = cartSavings(chosen);
  const choose = (ids: readonly string[], on: boolean) =>
    setLater((current) => {
      const next = new Set(current);
      for (const id of ids)
        if (on) next.delete(id);
        else next.add(id);
      return next;
    });
  const fees = useDeliveryFees(
    destinationId,
    groups.flatMap((group) => (group.seller ? [group.id] : [])),
    cartDeliveryKey(data?.items ?? []),
    refreshKey,
  );
  const homeMinor = waysFeeMinor(ordered, fees.items, 'HOME');
  const deskMinor = waysFeeMinor(ordered, fees.items, 'STOP_DESK');
  // The last way is kept where every shop ordered from offers it.
  const wanted = library.delivery?.mode ?? 'HOME';
  const way: DeliveryWay =
    deskMinor !== null && (wanted === 'STOP_DESK' || homeMinor === null) ? 'STOP_DESK' : 'HOME';
  const deliveryMinor = way === 'HOME' ? homeMinor : deskMinor;
  const totalMinor = cartDeliveryTotal(ordered, fees.items, way);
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
  const valid = ordered.length > 0;
  // Without a commune, the checkout asks for it; with one, its delivery must be known.
  const ready =
    valid &&
    !busy &&
    !source.loading &&
    !source.error &&
    (!destinationId || (totalMinor !== null && !fees.loading && !fees.error));
  const itemsMinor = ordered.reduce((sum, group) => sum + group.subtotalMinor, 0);
  function order() {
    if (!ready || !data) return;
    if (destinationId && !fees.isFresh()) {
      fees.reload();
      return;
    }
    // Pre-order items: checkout asks the buyer to accept the widest delivery window.
    const span = preorderSpan(chosen.map((line) => ({ preorder: line.offer?.preorder })));
    const query = new URLSearchParams(destinationId ? { destinationId } : {});
    if (span) {
      query.set('preorderMin', String(span.min));
      query.set('preorderMax', String(span.max));
    }
    const only = onlyParam(items, chosen);
    if (only) query.set('only', only);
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
      {items.length > 0 ? (
        <DeliveryBox
          place={place.full}
          loading={fees.loading}
          failed={!!fees.error}
          ways={[
            { way: 'STOP_DESK', feeMinor: deskMinor },
            { way: 'HOME', feeMinor: homeMinor },
          ]}
          value={way}
          onWay={(mode) => {
            if (library.delivery) library.rememberDelivery({ ...library.delivery, mode });
          }}
          onRetry={fees.reload}
        />
      ) : null}
      {items.length > 1 ? (
        <Text style={styles.pickHint}>
          {say(locale, [
            'Décochez ce que vous voulez commander plus tard.',
            'أزل علامة ما تريد طلبه لاحقًا.',
            'Untick what you want to order later.',
          ])}
        </Text>
      ) : null}
      {groups.map((group) => {
        const fee = fees.items?.find((item) => item.sellerId === group.id);
        const part = ordered.find((item) => item.id === group.id);
        const shipping = part ? wayFeeMinor(fee, part.subtotalMinor, way) : null;
        const buyable = group.items.filter((line) => line.state === 'AVAILABLE');
        const ids = buyable.map((line) => line.offerId);
        const all = ids.length > 0 && ids.every((id) => chosenIds.has(id));
        return (
          <View key={group.id} style={styles.shop}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={group.seller?.name ?? t.cart.unavailable}
              accessibilityState={{ checked: all ? true : part ? 'mixed' : false }}
              aria-checked={all ? true : part ? 'mixed' : false}
              disabled={ids.length === 0}
              onPress={() => choose(ids, !all)}
              style={styles.shopHead}
            >
              <Tick state={all ? 'on' : part ? 'some' : 'off'} off={ids.length === 0} />
              <Ionicons name="storefront" size={18} color={colors.muted} />
              <Text style={styles.shopName} numberOfLines={1}>
                {group.seller ? group.seller.name : t.cart.unavailable}
              </Text>
            </Pressable>
            {group.items
              .filter((line) => quantityOf(line) > 0)
              .map((line) => {
                const on = chosenIds.has(line.offerId);
                const usable = line.state === 'AVAILABLE';
                const title = line.product
                  ? withPack(
                      withVariant(localized(line.product.title, locale), line.offer?.variantLabel),
                      line.packSize,
                      locale,
                    )
                  : '—';
                return (
                  <View key={line.offerId} style={styles.line}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={title}
                      accessibilityState={{ checked: on, disabled: !usable }}
                      aria-checked={on}
                      disabled={!usable}
                      onPress={() => choose([line.offerId], !on)}
                      style={styles.tickHit}
                    >
                      <Tick state={on ? 'on' : 'off'} off={!usable} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={title}
                      disabled={!line.product}
                      onPress={() => {
                        if (line.product) router.push(`/product/${line.product.slug}`);
                      }}
                      style={!on && styles.dim}
                    >
                      {line.product ? (
                        <Photo
                          uri={imageUri(line.product.imageUrl, 'small')}
                          style={styles.thumb}
                        />
                      ) : (
                        <View style={styles.thumb} />
                      )}
                    </Pressable>
                    <View style={styles.lineBody}>
                      <View style={!on && styles.dim}>
                        <Text style={styles.title} numberOfLines={2}>
                          {title}
                        </Text>
                        {line.lineSubtotalMinor !== null ? (
                          <View style={styles.linePrice}>
                            <Text
                              style={[styles.price, struck(line) !== null && styles.promoPrice]}
                            >
                              {formatMoney(line.lineSubtotalMinor, locale)}
                            </Text>
                            {struck(line) !== null ? (
                              <Text style={styles.struck}>
                                {formatMoney(struck(line) as number, locale)}
                              </Text>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                      {line.offer?.preorder ? (
                        <PreorderNote preorder={line.offer.preorder} />
                      ) : null}
                      {line.state === 'UNAVAILABLE' ? (
                        <Badge label={t.cart.unavailable} tone="bad" />
                      ) : line.state === 'INSUFFICIENT_STOCK' ? (
                        <Badge label={t.cart.insufficient} tone="wait" />
                      ) : !on ? (
                        <Badge
                          label={say(locale, ['Pour plus tard', 'لوقت لاحق', 'For later'])}
                          tone="wait"
                        />
                      ) : null}
                      <View style={styles.controls}>
                        <View style={styles.stepperBox}>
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
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${t.cart.remove}, ${title}`}
                          onPress={() => void setQuantity(line, 0)}
                          disabled={busy !== null}
                          style={styles.remove}
                        >
                          <Ionicons name="trash-outline" size={21} color={colors.muted} />
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}
            {(() => {
              const more =
                group.seller && part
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
            {part && destinationId && !fees.loading && fees.items ? (
              <View style={styles.shipping}>
                <Ionicons
                  name={way === 'HOME' ? 'home-outline' : 'business-outline'}
                  size={18}
                  color={shipping === null ? colors.danger : colors.muted}
                />
                <Text style={styles.shippingText}>
                  {shipping === null
                    ? deliveryCopy.unsupported
                    : `${deliveryCopy.shipping}${fee?.deliveryDays ? ` · ${formatDeliveryDays(fee.deliveryDays, locale)}` : ''}`}
                </Text>
                {shipping !== null ? (
                  <Text style={[styles.shippingPrice, shipping === 0 && styles.freePrice]}>
                    {shipping === 0
                      ? say(locale, ['Gratuite', 'مجاني', 'Free'])
                      : formatMoney(shipping, locale)}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {part?.hasPreorder ? (
              <PreorderPayment
                subtotalMinor={part.subtotalMinor}
                shippingFeeMinor={shipping}
                depositMinor={part.depositMinor}
              />
            ) : null}
          </View>
        );
      })}
      {items.length > 0 ? (
        <View style={styles.sums}>
          <Sum
            label={`${say(locale, ['Articles', 'المنتجات', 'Items'])} (${chosen.reduce((sum, line) => sum + quantityOf(line), 0)})`}
            value={formatMoney(itemsMinor, locale)}
          />
          <Sum
            label={deliveryCopy.shipping}
            value={
              deliveryMinor === null
                ? deliveryCopy.unknown
                : deliveryMinor === 0
                  ? say(locale, ['Gratuite', 'مجاني', 'Free'])
                  : formatMoney(deliveryMinor, locale)
            }
            good={deliveryMinor === 0}
          />
          {saved > 0 ? (
            <Sum
              label={say(locale, ['Vous économisez', 'توفّر', 'You save'])}
              value={formatMoney(saved, locale)}
              good
            />
          ) : null}
          <View style={styles.sumLine} />
          <View style={styles.total}>
            <Text style={text.heading}>
              {ordered.some((group) => group.hasPreorder)
                ? t.preorder.orderTotal
                : say(locale, ['Total', 'المجموع', 'Total'])}
            </Text>
            <Text testID="cart-estimated-total" style={text.price}>
              {totalMinor === null
                ? formatMoney(itemsMinor, locale)
                : formatMoney(totalMinor, locale)}
            </Text>
          </View>
          <Text style={text.muted}>
            {ordered.some((group) => group.hasPreorder)
              ? t.preorder.paymentHelp
              : say(locale, [
                  'Vous payez à la réception.',
                  'تدفع عند الاستلام.',
                  'You pay on delivery.',
                ])}
          </Text>
          {waiting > 0 ? (
            <Notice>
              {say(locale, [
                waiting > 1
                  ? `${waiting} produits restent dans votre panier pour plus tard.`
                  : '1 produit reste dans votre panier pour plus tard.',
                waiting > 1
                  ? `تبقى ${waiting} منتجات في سلتك لوقت لاحق.`
                  : 'يبقى منتج واحد في سلتك لوقت لاحق.',
                waiting > 1
                  ? `${waiting} products stay in your cart for later.`
                  : '1 product stays in your cart for later.',
              ])}
            </Notice>
          ) : null}
        </View>
      ) : null}
      {/* The shops' paid promotions (owner, 2026-12-23), after the order button. */}
      <SponsoredRow items={sponsored} />
    </Screen>
  );
}

/** A round tick: chosen, some of them, or left for later. */
function Tick({ state, off }: { readonly state: 'on' | 'some' | 'off'; readonly off: boolean }) {
  return (
    <Ionicons
      name={
        state === 'on' ? 'checkmark-circle' : state === 'some' ? 'remove-circle' : 'ellipse-outline'
      }
      size={27}
      color={off ? colors.line : state === 'off' ? colors.border : colors.primary}
    />
  );
}

function Sum({
  label,
  value,
  good = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly good?: boolean;
}) {
  return (
    <View style={styles.total}>
      <Text style={text.body}>{label}</Text>
      <Text style={[styles.sumValue, good && styles.freePrice]}>{value}</Text>
    </View>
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
      <Ionicons name={icon} size={20} color={colors.ink} />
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
  pickHint: { fontSize: 14, fontWeight: '600', color: colors.muted, marginBottom: -4 },
  shop: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderRadius: 20,
    backgroundColor: colors.card,
  },
  shopHead: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 8 },
  shopName: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.ink },
  line: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.page,
  },
  tickHit: { width: 32, minHeight: 84, justifyContent: 'center' },
  dim: { opacity: 0.65 },
  thumb: { width: 84, height: 84, borderRadius: 16, backgroundColor: colors.surface },
  lineBody: { flex: 1, gap: 6 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.ink },
  price: { fontSize: 17, fontWeight: '800', color: colors.ink },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    backgroundColor: colors.surface,
  },
  stepper: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  quantity: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  shipping: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  shippingText: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  shippingPrice: { fontSize: 15, fontWeight: '800', color: colors.ink },
  freePrice: { color: colors.success },
  sums: { gap: 10, padding: 16, borderRadius: 20, backgroundColor: colors.card },
  sumValue: { fontSize: 15, fontWeight: '800', color: colors.ink },
  sumLine: { height: 1, backgroundColor: colors.line },
  total: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
