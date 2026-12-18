import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';

/** A seller discount code applied to one seller's items (already taken off the total). */
export function DiscountRow({
  discount,
}: {
  readonly discount:
    | {
        readonly code: string;
        readonly percentOff: number | null;
        readonly amountMinor: number;
        readonly automatic?: boolean | undefined;
      }
    | null
    | undefined;
}) {
  const { t, locale } = useI18n();
  if (!discount) return null;
  return (
    <View style={styles.row}>
      <Text style={[text.muted, styles.grow, styles.good]}>
        {t.order.discount}{' '}
        {discount.automatic
          ? locale === 'ar'
            ? 'تلقائي'
            : locale === 'en'
              ? 'automatic'
              : 'automatique'
          : discount.code}
        {discount.percentOff !== null ? ` (−${discount.percentOff} %)` : ''}
      </Text>
      <Text style={[text.muted, styles.good]}>−{formatMoney(discount.amountMinor, locale)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  grow: { flex: 1 },
  good: { color: colors.success },
});
