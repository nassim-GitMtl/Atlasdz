import { StyleSheet, Text, View } from 'react-native';

import { FlashCountdown } from '@/components/flash-countdown';
import { isFlashSale } from '@/lib/flash';
import { formatDate, formatMoney } from '@/lib/format';
import { discountPercent } from '@/lib/promotion';
import type { Locale } from '@/lib/types';

const say = (locale: Locale, words: readonly [string, string, string]) =>
  locale === 'ar' ? words[1] : locale === 'en' ? words[2] : words[0];

/**
 * The product screen's promotion block (owner, 2026-12-23, canvas QMz1gBAU1oMFZ5rHyQ6cPY), as on
 * the website: the cut, the shop's own regular price, the saving, the real end, the price after.
 */
export function PromoPanel({
  priceMinor,
  regularPriceMinor,
  endsAt,
  locale,
}: {
  readonly priceMinor: number;
  readonly regularPriceMinor: number;
  readonly endsAt?: string | null | undefined;
  readonly locale: Locale;
}) {
  const regular = formatMoney(regularPriceMinor, locale);
  const until = endsAt ? formatDate(endsAt, locale, true) : null;
  return (
    <View style={styles.box} accessibilityLabel={say(locale, ['Promotion', 'عرض', 'Deal'])}>
      <View style={styles.band}>
        <Text style={styles.bandTitle}>
          {say(locale, ['Promotion limitée', 'عرض محدود', 'Limited-time deal'])}
        </Text>
        {endsAt && isFlashSale(endsAt) ? (
          <View style={styles.clock}>
            <FlashCountdown endsAt={endsAt} locale={locale} />
          </View>
        ) : until ? (
          <Text style={styles.bandText}>
            {say(locale, [`jusqu’au ${until}`, `حتى ${until}`, `until ${until}`])}
          </Text>
        ) : null}
      </View>
      <View style={styles.body}>
        <View style={styles.priceRow}>
          <Text style={styles.cut}>−{discountPercent(priceMinor, regularPriceMinor)} %</Text>
          <Text style={styles.price}>{formatMoney(priceMinor, locale)}</Text>
        </View>
        <Text style={styles.line}>
          {say(locale, [
            'Prix habituel de la boutique : ',
            'السعر المعتاد للمتجر: ',
            'Shop’s usual price: ',
          ])}
          <Text style={styles.struck}>{regular}</Text>
          {' · '}
          {say(locale, ['vous économisez ', 'توفّر ', 'you save '])}
          <Text style={styles.save}>{formatMoney(regularPriceMinor - priceMinor, locale)}</Text>
        </Text>
        {until ? (
          <Text style={styles.after}>
            {say(locale, [
              `Prix en promotion jusqu’au ${until}, puis ${regular}.`,
              `السعر المخفّض حتى ${until}، ثم ${regular}.`,
              `Sale price until ${until}, then ${regular}.`,
            ])}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#f0c5cf', borderRadius: 12, overflow: 'hidden' },
  band: {
    backgroundColor: '#d0103a',
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  bandTitle: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
  bandText: { color: '#ffffff', fontWeight: '600', fontSize: 13 },
  clock: { backgroundColor: '#ffffff', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  body: { backgroundColor: '#fff7f9', padding: 14, gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  cut: { fontSize: 18, fontWeight: '800', color: '#b00d33' },
  price: { fontSize: 26, fontWeight: '800', color: '#141a2e' },
  line: { fontSize: 13, color: '#4a5270' },
  struck: { textDecorationLine: 'line-through' },
  save: { color: '#1a6b3a', fontWeight: '800' },
  after: { fontSize: 12, color: '#4a5270' },
});
