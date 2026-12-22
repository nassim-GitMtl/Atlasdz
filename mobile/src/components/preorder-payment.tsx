import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/** Requested payment split; a requested deposit has not yet been recorded as paid. */
export function PreorderPayment({
  subtotalMinor,
  shippingFeeMinor,
  depositMinor,
}: {
  readonly subtotalMinor: number;
  readonly shippingFeeMinor: number | null;
  readonly depositMinor: number | null;
}) {
  const { t, locale } = useI18n();
  const total = shippingFeeMinor === null ? null : subtotalMinor + shippingFeeMinor;
  const deposit = depositMinor === null ? null : Math.min(depositMinor, total ?? depositMinor);
  return (
    <View style={styles.box}>
      <Text style={text.heading}>{t.preorder.paymentTitle}</Text>
      {total !== null && (
        <View style={styles.row}>
          <Text style={[text.body, styles.label]}>{t.preorder.orderTotal}</Text>
          <Text style={text.body}>{formatMoney(total, locale)}</Text>
        </View>
      )}
      <View style={styles.row}>
        <Text style={[text.body, styles.label]}>{t.preorder.depositDue}</Text>
        <Text style={text.heading}>
          {deposit === null ? t.preorder.depositPending : formatMoney(deposit, locale)}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={[text.body, styles.label]}>{t.preorder.balanceDue}</Text>
        <Text style={text.heading}>
          {total === null || deposit === null
            ? t.preorder.balancePending
            : formatMoney(Math.max(0, total - deposit), locale)}
        </Text>
      </View>
      <Text style={text.muted}>{t.preorder.paymentHelp}</Text>
      {shippingFeeMinor === 0 && <Text style={text.muted}>{t.preorder.freeShippingHelp}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, paddingTop: 16 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  label: { flex: 1 },
});
