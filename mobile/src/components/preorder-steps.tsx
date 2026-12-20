import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { formatDate, formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import type { SellerOrder } from '@/lib/types';

/**
 * A pre-order's way (owner, 2026-12-20): sent, accepted with the deposit, bought, arrived in
 * Algeria; then the usual delivery steps. Amounts are those the shop recorded.
 */
export function PreorderSteps({ order }: { readonly order: SellerOrder }) {
  const { t, locale } = useI18n();
  const imported = order.preorderImport;
  const steps = [
    { key: 'PLACED', at: order.createdAt },
    { key: 'ACCEPTED', at: imported?.acceptedAt ?? null },
    { key: 'BOUGHT', at: imported?.boughtAt ?? null },
    { key: 'ARRIVED', at: imported?.arrivedAt ?? null },
  ] as const;
  return (
    <View style={styles.box}>
      {steps.map((step) => (
        <View key={step.key} style={styles.step}>
          <View style={[styles.dot, step.at ? styles.done : null]} />
          <Text style={step.at ? styles.label : styles.next}>
            {t.preorder.steps[step.key]}
            {step.at ? ` · ${formatDate(step.at, locale)}` : ''}
          </Text>
        </View>
      ))}
      {imported ? (
        <>
          <Text style={styles.label}>
            {t.preorder.paid} : {formatMoney(imported.depositMinor, locale)} · {t.preorder.left} :{' '}
            {formatMoney(Math.max(0, order.snapshot.totalMinor - imported.depositMinor), locale)}
          </Text>
          <Text style={styles.next}>{t.preorder.note}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, paddingVertical: 4 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.line },
  done: { backgroundColor: colors.success, borderColor: colors.success },
  label: { color: colors.ink, fontWeight: '600', flexShrink: 1 },
  next: { color: colors.muted, flexShrink: 1 },
});
