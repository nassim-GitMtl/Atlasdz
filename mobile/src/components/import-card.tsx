import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';

/**
 * « On peut l'importer pour vous » (owner, 2026-12-23, canvas MyLWzqzJw6Xp7tYZ67z2hH): under
 * every search, an empty one included, as on the site. What was searched starts the request.
 */
export function ImportCard({
  shopName,
  query = '',
}: {
  readonly shopName: string;
  readonly query?: string;
}) {
  const { locale } = useI18n();
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Ionicons name="airplane" size={22} color={colors.amber} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {say(locale, [
            'On peut l’importer pour vous',
            'يمكننا استيراده لك',
            'We can import it for you',
          ])}
        </Text>
      </View>
      <Text style={styles.text}>
        {say(locale, [
          `${shopName} vous envoie un prix et un délai. Gratuit et sans engagement.`,
          `يرسل لك ${shopName} السعر والمدة. مجانًا ودون التزام.`,
          `${shopName} sends you a price and a delay. Free, no commitment.`,
        ])}
      </Text>
      <Button
        label={
          query
            ? say(locale, ['Demander ce produit', 'اطلب هذا المنتج', 'Request this product'])
            : say(locale, ['Demander un produit', 'اطلب منتجًا', 'Request a product'])
        }
        onPress={() =>
          router.push(query ? `/import-request?q=${encodeURIComponent(query)}` : '/import-request')
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: colors.card },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navy,
  },
  title: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '800', color: colors.ink },
  text: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
