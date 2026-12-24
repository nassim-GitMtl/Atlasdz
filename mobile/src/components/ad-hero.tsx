import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { bestOffer } from '@/lib/home-feed';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { discountPercent } from '@/lib/promotion';
import { countSponsoredClick, type SponsoredItem } from '@/lib/sponsored';
import { colors } from '@/lib/theme';

/** Each at least 4.5:1 with its own inks. */
const TINTS = [
  { background: '#c9efe4', ink: '#0b2f27', soft: '#0b5c4b' },
  { background: '#e9d8fb', ink: '#2b1040', soft: '#5f2c8c' },
  { background: '#ffe7bd', ink: '#101522', soft: '#6b4300' },
] as const;

/**
 * One paid ad among the home banners (owner, 2026-12-23, canvas 69273oBfTGCMtyCpHvBjFY), always
 * marked « Sponsorisé ». The old price shows only while the shop's promotion really runs.
 */
export function AdHero({ item, at }: { readonly item: SponsoredItem; readonly at: number }) {
  const { locale } = useI18n();
  const hidden = useHidden();
  const { product, promotionId } = item;
  const offer = bestOffer(product, hidden.sellerBlocked);
  if (!offer) return null;
  const tint = TINTS[at % TINTS.length] ?? TINTS[0];
  const title = localized(product.title, locale);
  const price = formatMoney(offer.priceMinor, locale);
  const regular = offer.regularPriceMinor ?? 0;
  const cut = regular > offer.priceMinor ? discountPercent(offer.priceMinor, regular) : 0;
  const sponsored = say(locale, ['Sponsorisé', 'إعلان', 'Sponsored']);
  // Several shops can sell this product: the ad's shop is named only when it is the one.
  const [shop, ...others] = [...new Set(product.offers.map((o) => o.seller.name))];
  const label = shop && others.length === 0 ? `${sponsored} · ${shop}` : sponsored;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}, ${title}, ${price}`}
      onPress={() => {
        countSponsoredClick(promotionId);
        router.push(`/product/${product.slug}`);
      }}
      style={[
        styles.card,
        { backgroundColor: tint.background },
        locale === 'ar' && { height: BANNER_TALL },
      ]}
    >
      <View style={styles.copy}>
        <Text style={[styles.label, { color: tint.soft }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.title, { color: tint.ink }]} numberOfLines={2}>
          {title}
        </Text>
        <View style={styles.prices}>
          <Text style={[styles.price, { color: tint.ink }]}>{price}</Text>
          {cut > 0 ? (
            <Text style={[styles.regular, { color: tint.soft }]}>
              {formatMoney(regular, locale)}
            </Text>
          ) : null}
        </View>
        <View style={styles.cta}>
          <Text style={styles.ctaText}>
            {say(locale, ['Voir le produit', 'عرض المنتج', 'See the product'])}
          </Text>
        </View>
      </View>
      <View style={styles.photoBox}>
        <Photo uri={imageUri(product.imageUrl, 'small')} style={styles.photo} />
        {cut > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>−{cut} %</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** « On l'importe pour vous », on top of the import category's products (owner, 2026-12-23). */
export function ImportHero({ shopName }: { readonly shopName: string }) {
  const { locale } = useI18n();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push('/import-request')}
      style={[
        styles.card,
        { backgroundColor: colors.navy },
        locale === 'ar' && { height: BANNER_TALL },
      ]}
    >
      <View style={styles.copy}>
        <Text style={[styles.label, { color: '#c7d0e6' }]} numberOfLines={1}>
          {say(locale, ['Atlas DZ · Importation', 'Atlas DZ · استيراد', 'Atlas DZ · Import'])}
        </Text>
        <Text style={[styles.title, { color: '#fff' }]} numberOfLines={2}>
          {say(locale, [
            'Introuvable ici ? On l’importe pour vous',
            'لم تجده هنا؟ نستورده لك',
            'Not here? We import it for you',
          ])}
        </Text>
        <Text style={styles.note} numberOfLines={1}>
          {say(locale, [
            `Prix envoyé par ${shopName}`,
            `السعر من ${shopName}`,
            `Price from ${shopName}`,
          ])}
        </Text>
        <View style={[styles.cta, { backgroundColor: colors.amber }]}>
          <Text style={[styles.ctaText, { color: colors.amberInk }]}>
            {say(locale, ['Demander', 'اطلب الآن', 'Ask for it'])}
          </Text>
        </View>
      </View>
      <View style={styles.plane}>
        <Ionicons name="airplane" size={40} color={colors.amber} />
      </View>
    </Pressable>
  );
}

/** Every home banner has the same height; Arabic lines are taller. */
const BANNER = 188;
const BANNER_TALL = 216;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    height: BANNER,
    gap: 12,
    padding: 16,
    borderRadius: 22,
  },
  copy: { flex: 1, gap: 5 },
  label: { fontSize: 12, fontWeight: '800' },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '800' },
  note: { fontSize: 13, fontWeight: '600', color: '#c7d0e6' },
  prices: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 6 },
  price: { fontSize: 21, fontWeight: '800', letterSpacing: -0.5 },
  regular: { fontSize: 13, textDecorationLine: 'line-through' },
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
    width: 116,
    height: 116,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  photo: { width: '100%', height: '100%' },
  plane: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navySub,
  },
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
