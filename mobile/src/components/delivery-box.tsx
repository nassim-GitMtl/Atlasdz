import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { CommuneSheet } from '@/components/commune-sheet';
import type { Place } from '@/components/place-picker';
import { Text } from '@/components/text';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';

export type DeliveryWay = 'HOME' | 'STOP_DESK';
export interface WayChoice {
  readonly way: DeliveryWay;
  /** For every shop ordered from; null: not delivered this way. */
  readonly feeMinor: number | null;
  readonly note?: string | null;
}

/**
 * Where and how the order arrives (owner, 2026-12-24), the same in the cart and on the order
 * page: the commune on one line, then home or office, each with its price.
 */
export function DeliveryBox({
  place,
  loading,
  failed,
  ways,
  value,
  onWay,
  onPlace,
  onRetry,
}: {
  /** « Sour, Mostaganem »; null: no commune yet. */
  readonly place: string | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly ways: readonly WayChoice[];
  readonly value: DeliveryWay;
  readonly onWay: (way: DeliveryWay) => void;
  readonly onPlace?: (wilaya: Place | null, commune: Place) => void;
  readonly onRetry: () => void;
}) {
  const { locale } = useI18n();
  const [picking, setPicking] = useState(false);
  const name = (way: DeliveryWay) =>
    way === 'HOME'
      ? say(locale, ['À domicile', 'إلى المنزل', 'At home'])
      : say(locale, ['Au bureau', 'في المكتب', 'At the office']);
  const hint = (way: DeliveryWay) =>
    way === 'HOME'
      ? say(locale, ['Livré chez vous', 'يصلك إلى البيت', 'Brought to your door'])
      : say(locale, ['À retirer près de vous', 'تستلمه قرب منزلك', 'Collected near you']);
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          place
            ? `${say(locale, ['Livrer à', 'التوصيل إلى', 'Deliver to'])} ${place}. ${say(locale, ['Changer', 'تغيير', 'Change'])}`
            : say(locale, ['Choisir ma commune', 'اختر بلديتي', 'Choose my commune'])
        }
        onPress={() => setPicking(true)}
        style={({ pressed }) => [
          styles.place,
          !place && styles.placeEmpty,
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={styles.pin}>
          <Ionicons name="location" size={22} color={colors.amber} />
        </View>
        <View style={styles.grow}>
          <Text style={styles.small}>
            {place
              ? say(locale, ['Livrer à', 'التوصيل إلى', 'Deliver to'])
              : say(locale, ['Où livrer ?', 'أين نوصل؟', 'Where to?'])}
          </Text>
          <Text style={styles.placeName} numberOfLines={1}>
            {place ?? say(locale, ['Choisir ma commune', 'اختر بلديتي', 'Choose my commune'])}
          </Text>
        </View>
        <Text style={styles.change}>
          {place
            ? say(locale, ['Changer', 'تغيير', 'Change'])
            : say(locale, ['Choisir', 'اختيار', 'Choose'])}
        </Text>
      </Pressable>
      {place && failed ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryText}>
            {say(locale, [
              'Prix de livraison indisponible. Toucher pour réessayer.',
              'سعر التوصيل غير متاح. المس لإعادة المحاولة.',
              'Delivery price unavailable. Tap to try again.',
            ])}
          </Text>
        </Pressable>
      ) : null}
      {place && !failed ? (
        <View accessibilityRole="radiogroup" style={styles.ways}>
          {ways.map(({ way, feeMinor, note }) => {
            const on = value === way && feeMinor !== null;
            const off = feeMinor === null;
            return (
              <Pressable
                key={way}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: off }}
                aria-checked={on}
                disabled={off || loading}
                onPress={() => onWay(way)}
                style={[styles.way, on && styles.wayOn, off && !loading && styles.wayOff]}
              >
                <View style={styles.wayHead}>
                  <Ionicons
                    name={way === 'HOME' ? 'home' : 'business'}
                    size={20}
                    color={on ? colors.primary : colors.muted}
                  />
                  <Ionicons
                    name={on ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={on ? colors.primary : colors.border}
                  />
                </View>
                <Text style={styles.wayName}>{name(way)}</Text>
                {loading ? (
                  <ActivityIndicator size="small" color={colors.primary} style={styles.wait} />
                ) : (
                  <Text
                    style={[
                      styles.wayPrice,
                      feeMinor === 0 && styles.free,
                      off && styles.unavailable,
                    ]}
                  >
                    {feeMinor === null
                      ? say(locale, ['Indisponible', 'غير متاح', 'Not available'])
                      : feeMinor === 0
                        ? say(locale, ['Gratuit', 'مجاني', 'Free'])
                        : formatMoney(feeMinor, locale)}
                  </Text>
                )}
                <Text style={styles.wayNote}>{note ?? hint(way)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <CommuneSheet
        forced={picking}
        asks={false}
        {...(onPlace ? { onPick: onPlace } : {})}
        onClose={() => setPicking(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 12,
    borderRadius: 20,
    backgroundColor: colors.card,
  },
  grow: { flex: 1, gap: 1 },
  place: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    paddingEnd: 14,
    borderRadius: 16,
    backgroundColor: colors.navy,
  },
  placeEmpty: { backgroundColor: colors.navySub },
  pin: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  small: { fontSize: 12, fontWeight: '600', color: '#c7d0e6' },
  placeName: { fontSize: 16, fontWeight: '800', color: '#fff' },
  change: { fontSize: 14, fontWeight: '800', color: colors.amber },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  retryText: { fontSize: 14, fontWeight: '700', color: colors.danger },
  ways: { flexDirection: 'row', gap: 10 },
  way: {
    flex: 1,
    gap: 3,
    padding: 12,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  wayOn: { borderColor: colors.primary, backgroundColor: '#f5f8ff' },
  wayOff: { backgroundColor: colors.page, borderStyle: 'dashed' },
  wayHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  wayName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  wayPrice: { fontSize: 18, lineHeight: 25, fontWeight: '800', color: colors.ink },
  wait: { alignSelf: 'flex-start', height: 25 },
  free: { color: colors.success },
  unavailable: { fontSize: 14, color: colors.muted },
  wayNote: { fontSize: 12, lineHeight: 17, color: colors.muted },
});
