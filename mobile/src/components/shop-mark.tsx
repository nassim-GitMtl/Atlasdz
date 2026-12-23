import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { imageUri } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { formatRating } from '@/lib/reviews';
import { colors } from '@/lib/theme';

interface Shop {
  readonly slug: string;
  readonly name: string;
  readonly logoUrl?: string | null | undefined;
  readonly verifiedAt?: string | null | undefined;
}

/** Up to two initials, for a shop without a logo. */
export const shopInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');

function Logo({ shop, size }: { readonly shop: Shop; readonly size: number }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  return shop.logoUrl ? (
    <Photo uri={imageUri(shop.logoUrl, 'small')} style={[styles.logo, box]} />
  ) : (
    <View style={[styles.logo, styles.initials, box]}>
      <Text style={[styles.initialsText, { fontSize: size * 0.4 }]}>{shopInitials(shop.name)}</Text>
    </View>
  );
}

/** The shop on a product card (owner, 2026-12-22): logo, bold name, tick when staff verified. */
export function ShopMark({ shop }: { readonly shop: Shop }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={shop.name}
      hitSlop={6}
      onPress={() => router.push(`/store/${shop.slug}`)}
      style={styles.mark}
    >
      <Logo shop={shop} size={18} />
      <Text style={styles.markName} numberOfLines={1}>
        {shop.name}
      </Text>
      {shop.verifiedAt ? (
        <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
      ) : null}
    </Pressable>
  );
}

/** The shop on the product page: real rating only, when it has reviews. */
export function ShopPanel({
  shop,
  rating,
}: {
  readonly shop: Shop;
  readonly rating: { readonly average: number | null; readonly count: number } | undefined;
}) {
  const { locale } = useI18n();
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(`/store/${shop.slug}`)}
      style={({ pressed }) => [styles.panel, pressed && { opacity: 0.85 }]}
    >
      <Logo shop={shop} size={44} />
      <View style={styles.grow}>
        <View style={styles.row}>
          <Text style={styles.panelName} numberOfLines={1}>
            {shop.name}
          </Text>
          {shop.verifiedAt ? (
            <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
          ) : null}
        </View>
        {rating && rating.average !== null && rating.count > 0 ? (
          <Text style={styles.rating}>
            ★ {formatRating(rating.average, locale)} ·{' '}
            {say(`${rating.count} avis`, `${rating.count} تقييم`, `${rating.count} reviews`)}
          </Text>
        ) : null}
        <Text style={styles.link}>
          {say('Voir la boutique', 'زيارة المتجر', 'Visit the shop')} ›
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  markName: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.ink },
  logo: { borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  initials: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft },
  initialsText: { fontWeight: '800', color: colors.primary },
  panel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  grow: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  panelName: { flexShrink: 1, fontSize: 16, fontWeight: '800', color: colors.ink },
  rating: { fontSize: 13, color: colors.muted },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
