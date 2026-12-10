import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { SIMPLE_STEPS, simpleStep, type SimpleStep } from '@/lib/collections';
import type { Locale, SellerOrder } from '@/lib/types';
import { colors } from '@/lib/theme';

const say = (locale: Locale, fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;
export const stepLabel = (step: SimpleStep, seller: boolean, locale: Locale) =>
  ({
    NEW: seller ? say(locale, 'Nouvelle', 'جديد', 'New') : say(locale, 'Envoyée', 'مُرسل', 'Sent'),
    ACCEPTED: say(locale, 'Acceptée', 'مقبول', 'Accepted'),
    SHIPPED: say(locale, 'Expédiée', 'مشحون', 'Shipped'),
    DELIVERED: say(locale, 'Livrée', 'مُسلَّم', 'Delivered'),
    PROBLEM: say(locale, 'Problème', 'مشكلة', 'Problem'),
  })[step];

/** The order's simple steps (owner, 2026-12-10), with the detailed status in words. */
export function OrderSteps({
  status,
  seller,
  locale,
  detail,
}: {
  readonly status: SellerOrder['status'];
  readonly seller: boolean;
  readonly locale: Locale;
  readonly detail: string;
}) {
  const step = simpleStep(status);
  if (step === 'PROBLEM')
    return (
      <View style={styles.problem} accessibilityRole="text">
        <Text style={styles.problemTag}>{stepLabel('PROBLEM', seller, locale)}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    );
  const index = SIMPLE_STEPS.indexOf(step);
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={`${stepLabel(step, seller, locale)} (${index + 1}/4). ${detail}`}
    >
      <View style={styles.row}>
        {SIMPLE_STEPS.map((name, i) => (
          <View key={name} style={styles.step}>
            {i > 0 ? <View style={[styles.line, i <= index && styles.lineOn]} /> : null}
            <View
              style={[styles.dot, i < index && styles.dotDone, i === index && styles.dotCurrent]}
            >
              <Text style={[styles.dotText, i < index && styles.dotTextDone]}>
                {i < index ? '✓' : String(i + 1)}
              </Text>
            </View>
            <Text style={[styles.label, i === index && styles.labelCurrent]}>
              {stepLabel(name, seller, locale)}
            </Text>
          </View>
        ))}
      </View>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 4 },
  line: {
    position: 'absolute',
    top: 14,
    end: '50%',
    width: '100%',
    height: 2,
    backgroundColor: colors.line,
  },
  lineOn: { backgroundColor: colors.primary },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { borderColor: colors.primary, backgroundColor: colors.primary },
  dotCurrent: { borderColor: colors.primary },
  dotText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  dotTextDone: { color: '#fff' },
  label: { fontSize: 12, fontWeight: '600', color: colors.muted, textAlign: 'center' },
  labelCurrent: { color: colors.ink, fontWeight: '800' },
  detail: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  problem: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  problemTag: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 3,
    overflow: 'hidden',
  },
});
