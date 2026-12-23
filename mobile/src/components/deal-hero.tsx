import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { discountPercent, endsInLabel } from '@/lib/promotion';
import { colors } from '@/lib/theme';
import type { CatalogProduct } from '@/lib/types';

/**
 * One running promotion as a wide amber card (owner, 2026-12-23, canvas
 * 69273oBfTGCMtyCpHvBjFY): shown when only one or two deals run, so the home page never shows
 * a half-empty shelf.
 */
export function DealHero({ product }: { readonly product: CatalogProduct }) {
  const { locale } = useI18n();
  const hidden = useHidden();
  // The cheapest promoted offer from a shop this customer did not block.
  const offer = product.offers
    .filter(
      (o) =>
        !hidden.sellerBlocked(o.seller.id) &&
        !!o.regularPriceMinor &&
        o.regularPriceMinor > o.priceMinor,
    )
    .sort((a, b) => a.priceMinor - b.priceMinor)[0];
  if (!offer?.regularPriceMinor) return null;
  const title = localized(product.title, locale);
  const cut = discountPercent(offer.priceMinor, offer.regularPriceMinor);
  const endsIn = endsInLabel(offer.promotionEndsAt, locale);
  const price = formatMoney(offer.priceMinor, locale);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}, ${price}, −${cut} %`}
      onPress={() => router.push(`/product/${product.slug}`)}
      style={styles.card}
    >
      <View style={styles.copy}>
        <Text style={styles.label}>
          {say(locale, ['Offre du moment', 'عرض اللحظة', 'Deal of the moment'])}
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.shop} numberOfLines={1}>
          {offer.seller.name}
        </Text>
        <View style={styles.prices}>
          <Text style={styles.price}>{price}</Text>
          <Text style={styles.regular}>{formatMoney(offer.regularPriceMinor, locale)}</Text>
        </View>
        {endsIn ? (
          <View style={styles.when}>
            <Ionicons name="time-outline" size={15} color={colors.amberInk} />
            <Text style={styles.whenText}>
              {say(locale, ['Fin dans', 'ينتهي خلال', 'Ends in'])} {endsIn}
            </Text>
          </View>
        ) : null}
        <View style={styles.cta}>
          <Text style={styles.ctaText}>
            {say(locale, ['J’en profite', 'استفد الآن', 'Get the deal'])}
          </Text>
        </View>
      </View>
      <View style={styles.photoBox}>
        <Photo uri={imageUri(product.imageUrl, 'small')} style={styles.photo} />
        <View style={styles.badge}>
          <Text style={styles.badgeText}>−{cut} %</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.amber,
  },
  copy: { flex: 1, gap: 6 },
  when: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 12, fontWeight: '800', color: colors.amberInk },
  whenText: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.amberInk },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '800', color: colors.amberInk },
  shop: { fontSize: 13, color: '#4a3a12' },
  prices: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  price: { fontSize: 26, fontWeight: '800', color: colors.amberInk, letterSpacing: -0.5 },
  regular: { fontSize: 14, color: '#4a3a12', textDecorationLine: 'line-through' },
  cta: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.navy,
  },
  ctaText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  photoBox: {
    width: 128,
    height: 128,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  photo: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    top: 8,
    start: 8,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    backgroundColor: '#b00d33',
  },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '800' },
});
