import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { AD_NAMES, type AdKind } from '@/lib/ads';
import { addDays } from '@/lib/calendar';
import { dayText, formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';
import type { Locale, StatementLine } from '@/lib/types';

function label(line: StatementLine, locale: Locale, deliveredOrders: number): string {
  if (line.kind === 'PLAN') return say(locale, ['Abonnement Pro', 'اشتراك Pro', 'Pro plan']);
  if (line.kind === 'COMMISSION')
    return say(locale, [
      `Commission · ${deliveredOrders} commande(s) livrée(s)`,
      `العمولة · ${deliveredOrders} طلب مُسلَّم`,
      `Commission · ${deliveredOrders} delivered order(s)`,
    ]);
  if (line.kind === 'COURIER_FEE')
    return say(locale, [
      `Frais Atlas DZ inclus dans les livraisons encaissées · ${line.days ?? 0} colis`,
      `رسوم Atlas DZ ضمن مبالغ التوصيل المحصلة · ${line.days ?? 0} طرود`,
      `Atlas DZ fees inside the delivery prices you collected · ${line.days ?? 0} parcels`,
    ]);
  if (line.kind === 'CREDIT')
    return say(locale, ['Crédit publicitaire déduit', 'رصيد إعلاني مخصوم', 'Ad credit applied']);
  const place = AD_NAMES[line.place as AdKind];
  return [place ? say(locale, place) : line.place, line.title].filter(Boolean).join(' · ');
}

function detail(line: StatementLine, locale: Locale): string {
  const parts: string[] = [];
  // The end date is the day after the last one billed.
  if (line.startsOn && line.endsOn)
    parts.push(`${dayText(line.startsOn, locale)} → ${dayText(addDays(line.endsOn, -1), locale)}`);
  if (line.days !== null && line.kind !== 'COURIER_FEE')
    parts.push(`${line.days} ${say(locale, ['j', 'يوم', 'd'])}`);
  if (line.unitMinor !== null && line.kind === 'PROMOTION')
    parts.push(
      line.amountMinor === 0
        ? say(locale, ['offert', 'مجاني', 'free'])
        : `× ${formatMoney(line.unitMinor, locale)}`,
    );
  if (line.unitMinor !== null && line.kind === 'PLAN')
    parts.push(`${formatMoney(line.unitMinor, locale)} / ${say(locale, ['mois', 'شهر', 'month'])}`);
  return parts.join(' · ');
}

/** What a bill is made of: each line with its dates and amount, then the total. */
export function BillLines({
  lines,
  deliveredOrders,
  totalMinor,
  totalLabel,
}: {
  readonly lines: readonly StatementLine[];
  readonly deliveredOrders: number;
  readonly totalMinor: number;
  readonly totalLabel: string;
}) {
  const { locale } = useI18n();
  return (
    <View>
      {lines.length === 0 ? (
        <Text style={styles.detail}>
          {say(locale, ['Rien à facturer.', 'لا شيء للفوترة.', 'Nothing to bill.'])}
        </Text>
      ) : null}
      {lines.map((line, index) => {
        const more = detail(line, locale);
        return (
          <View key={`${line.kind}-${index}`} style={styles.line}>
            <View style={styles.grow}>
              <Text style={styles.name}>{label(line, locale, deliveredOrders)}</Text>
              {more ? <Text style={styles.detail}>{more}</Text> : null}
            </View>
            <Text style={styles.amount}>{formatMoney(line.amountMinor, locale)}</Text>
          </View>
        );
      })}
      <View style={[styles.line, styles.total]}>
        <Text style={[styles.totalText, styles.grow]}>{totalLabel}</Text>
        <Text style={styles.totalText}>{formatMoney(totalMinor, locale)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 8 },
  grow: { flex: 1, gap: 2 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.ink },
  detail: { fontSize: 13, lineHeight: 19, color: colors.muted },
  amount: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  total: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
  totalText: { fontSize: 16, fontWeight: '800', color: colors.ink },
});
