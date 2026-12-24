import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { FavoriteButton } from '@/components/favorite-button';
import { Photo } from '@/components/photo';
import { QuickAdd } from '@/components/quick-add';
import { ShopMark } from '@/components/shop-mark';
import { summarize, type ProductSummary } from '@/lib/collections';
import { imageUri } from '@/lib/config';
import { fill, formatMoney, localized } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { discountPercent, endsInLabel } from '@/lib/promotion';
import { isFlashSale } from '@/lib/flash';
import { FlashCountdown } from './flash-countdown';
import { colors } from '@/lib/theme';
import type { CatalogProduct } from '@/lib/types';
import { offerAvailable, packLabel } from '@/lib/packs';

/** Catalogue card: lowest price, number of sellers, stock, favorite heart. */
export function ProductCard({
  product,
  compact = false,
  quick = false,
  onOpen,
  onAdded,
}: {
  readonly product: CatalogProduct;
  readonly compact?: boolean;
  /** The home's white card with « + » (owner, 2026-12-23). */
  readonly quick?: boolean;
  /** Called as the card opens the product (a sponsored card counts its click). */
  readonly onOpen?: () => void;
  /** After the « + »; without it the cart opens in a popup. */
  readonly onAdded?: () => void;
}) {
  const hidden = useHidden();
  // Every offer from a shop this customer blocked: the product does not show.
  if (product.offers.length > 0 && product.offers.every((o) => hidden.sellerBlocked(o.seller.id)))
    return null;
  return (
    <VisibleProductCard
      product={product}
      compact={compact}
      quick={quick}
      onOpen={onOpen}
      onAdded={onAdded}
    />
  );
}

function VisibleProductCard({
  product,
  compact,
  quick,
  onOpen,
  onAdded,
}: {
  readonly product: CatalogProduct;
  readonly compact: boolean;
  readonly quick: boolean;
  readonly onOpen?: (() => void) | undefined;
  readonly onAdded?: (() => void) | undefined;
}) {
  const { t } = useI18n();
  const inStock = product.offers.some(offerAvailable);
  const sellers = new Set(product.offers.map((offer) => offer.seller.id)).size;
  // One shop in stock: its logo and name stand out (owner, 2026-12-22).
  const shop = inStock && sellers === 1 ? product.offers[0]?.seller : undefined;
  const meta = !inStock
    ? t.home.outOfStock
    : shop
      ? undefined
      : fill(t.home.sellers, { n: sellers });
  const item = summarize(product);
  // A running promotion on the cheapest offer shows with the seller's real regular price.
  const promoted = product.offers.find(
    (offer) =>
      !item.packSize &&
      offer.sellsUnit !== false &&
      offer.priceMinor === item.priceMinor &&
      offer.regularPriceMinor,
  );
  return (
    <SummaryCard
      item={item}
      meta={meta}
      shop={shop}
      from={product.offers.length > 1}
      regularPriceMinor={promoted?.regularPriceMinor ?? null}
      promotionEndsAt={promoted?.promotionEndsAt ?? null}
      compact={compact}
      autoPercent={product.offers.find((offer) => offer.autoDiscount)?.autoDiscount?.percentOff}
      importWindow={product.offers.find((offer) => offer.preorder)?.preorder ?? null}
      action={
        quick && inStock ? (
          <QuickAdd product={product} onOpen={onOpen} onAdded={onAdded} />
        ) : undefined
      }
      tile={quick}
      onOpen={onOpen}
    />
  );
}

/** Card from what the phone remembers (favorites, recently viewed) or from the catalogue. */
export function SummaryCard({
  item,
  meta,
  shop,
  compact = false,
  from = true,
  regularPriceMinor = null,
  promotionEndsAt = null,
  autoPercent,
  importWindow = null,
  action,
  tile = false,
  onOpen,
}: {
  readonly item: ProductSummary;
  readonly meta?: string | undefined;
  readonly shop?: Parameters<typeof ShopMark>[0]['shop'] | undefined;
  readonly compact?: boolean;
  /** Several offers: the price shown is the lowest one. */
  readonly from?: boolean;
  readonly regularPriceMinor?: number | null;
  /** When the promotion ends: within 48 hours it is a flash sale with a countdown. */
  readonly promotionEndsAt?: string | null;
  /** The shop's automatic discount (owner, 2026-12-11), applied in the cart. */
  readonly autoPercent?: number | undefined;
  /** An import to order (owner, 2026-12-21): « ✈️ Import · 20–35 j ». */
  readonly importWindow?: { readonly minDays: number; readonly maxDays: number } | null;
  /** A button at the bottom corner of the card. */
  readonly action?: ReactNode;
  /** White card on the grey page: photo to the edges, text inside. */
  readonly tile?: boolean;
  readonly onOpen?: (() => void) | undefined;
}) {
  const { t, locale } = useI18n();
  const title = localized(item.title, locale);
  const flash = isFlashSale(promotionEndsAt) ? promotionEndsAt : null;
  // A running price promotion (owner, 2026-12-23): red « −25 % » on the photo, red price, end.
  const cut =
    regularPriceMinor && regularPriceMinor > item.priceMinor
      ? discountPercent(item.priceMinor, regularPriceMinor)
      : null;
  const endsIn = cut !== null && !flash ? endsInLabel(promotionEndsAt, locale) : null;
  const importBadge = importWindow ? (
    <Text style={[styles.importBadge, tile && styles.importOnPhoto]}>
      {`✈️ ${locale === 'ar' ? 'استيراد' : 'Import'} · ${importWindow.minDays}–${importWindow.maxDays} ${locale === 'ar' ? 'يوم' : locale === 'en' ? 'd' : 'j'}`}
    </Text>
  ) : null;
  return (
    <View style={[styles.card, compact && styles.compact, tile && styles.tile]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={title}
        onPress={() => {
          onOpen?.();
          router.push(`/product/${item.slug}`);
        }}
        style={({ pressed }) => [styles.press, pressed && { opacity: 0.85 }]}
      >
        <View style={styles.visual}>
          <Photo
            uri={imageUri(item.imageUrl, 'small')}
            style={[styles.image, tile && styles.tileImage]}
          />
          {cut !== null ? <Text style={styles.dealBadge}>−{cut} %</Text> : null}
          {/* On the photo: the « + » takes the corner below. */}
          {tile ? importBadge : null}
        </View>
        <View
          style={[
            styles.body,
            tile && styles.tileBody,
            action ? styles.withAction : null,
            action && compact ? styles.under : null,
          ]}
        >
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          {/* One fixed-height line, so prices line up across a row (owner, 2026-12-23). */}
          <View style={styles.shopLine}>
            {shop ? <ShopMark shop={shop} /> : null}
            {meta ? <Text style={styles.meta}>{meta}</Text> : null}
          </View>
          <Text
            // One line, never cut in two: a narrow card has its « + » under the price.
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[
              styles.price,
              cut !== null && styles.dealPrice,
              action && !compact ? styles.beside : null,
            ]}
          >
            {from
              ? fill(t.home.from, { price: formatMoney(item.priceMinor, locale) })
              : formatMoney(item.priceMinor, locale)}
          </Text>
          {item.packSize ? (
            <Text style={styles.meta}>{packLabel(item.packSize, locale)}</Text>
          ) : null}
          {cut !== null && regularPriceMinor ? (
            <Text style={[styles.regular, action ? styles.clear : null]}>
              {formatMoney(regularPriceMinor, locale)}
            </Text>
          ) : null}
          {endsIn ? (
            <Text style={[styles.ends, action ? styles.clear : null]}>
              {locale === 'ar' ? 'ينتهي خلال' : locale === 'en' ? 'Ends in' : 'Fin dans'} {endsIn}
            </Text>
          ) : null}
          {flash && regularPriceMinor && regularPriceMinor > item.priceMinor ? (
            <FlashCountdown endsAt={flash} locale={locale} />
          ) : null}
          {tile ? null : importBadge}
          {autoPercent ? (
            <Text style={styles.autoDiscount}>
              {locale === 'ar'
                ? `−${autoPercent} ٪ في السلة`
                : locale === 'en'
                  ? `−${autoPercent}% in the cart`
                  : `−${autoPercent} % au panier`}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <FavoriteButton item={item} floating />
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  importBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: '#fff1de',
    color: '#7a3e00',
    fontSize: 12,
    fontWeight: '700',
  },
  importOnPhoto: { position: 'absolute', bottom: 8, start: 8, marginTop: 0 },
  autoDiscount: { fontSize: 12, fontWeight: '800', color: '#b02a17' },
  card: { flex: 1, backgroundColor: colors.card },
  // Grow, shrink and basis spelled out: on the web « flex: 0 » kept the 0 % basis of « flex: 1 ».
  compact: { width: 150, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  tile: { borderRadius: 18, overflow: 'hidden' },
  tileImage: { borderRadius: 0 },
  tileBody: { paddingHorizontal: 10, paddingBottom: 12 },
  // The price keeps clear of the button at the corner.
  withAction: { minHeight: 112 },
  under: { minHeight: 166 },
  beside: { paddingEnd: 44, minHeight: 44, textAlignVertical: 'center' },
  clear: { paddingEnd: 40 },
  action: { position: 'absolute', end: 8, bottom: 8 },
  image: { width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: colors.surface },
  body: { paddingTop: 8, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '800', color: colors.ink, minHeight: 40 },
  shopLine: { minHeight: 22, justifyContent: 'center' },
  price: { fontSize: 17, fontWeight: '800', color: colors.primary },
  meta: { fontSize: 12, fontWeight: '600', color: colors.muted },
  press: { width: '100%' },
  visual: { width: '100%' },
  dealBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#d0103a',
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  dealPrice: { color: '#b00d33' },
  ends: { fontSize: 11, fontWeight: '700', color: '#8a1a33' },
  regular: { fontSize: 12, color: colors.muted, textDecorationLine: 'line-through' },
});
