import { ScrollView, StyleSheet, View } from 'react-native';

import { ProductCard } from '@/components/product-card';
import { Text } from '@/components/text';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { countSponsoredClick, type SponsoredItem } from '@/lib/sponsored';
import { colors } from '@/lib/theme';

/**
 * A row of the shops' paid promotions, always marked « Sponsorisé » (owner, 2026-12-23).
 * Nothing shows while no shop pays for the slot; each open counts a click.
 */
export function SponsoredRow({ items }: { readonly items: readonly SponsoredItem[] }) {
  const { locale } = useI18n();
  if (items.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          {say(locale, ['Mis en avant par les boutiques', 'تبرزها المتاجر', 'Featured by shops'])}
        </Text>
        <Text style={styles.label}>{say(locale, ['Sponsorisé', 'إعلان', 'Sponsored'])}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
      >
        {items.map(({ promotionId, product }) => (
          <ProductCard
            key={promotionId}
            product={product}
            compact
            onOpen={() => countSponsoredClick(promotionId)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1, fontSize: 20, fontWeight: '800', color: colors.ink },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  list: { gap: 12, paddingVertical: 2 },
});
