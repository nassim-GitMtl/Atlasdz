import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Fennou } from '@/components/fennou';
import { ProductCard } from '@/components/product-card';
import { Text } from '@/components/text';
import { Empty, LoadState, Screen, text } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { listPromotions, type PromoSort } from '@/lib/promo-list';
import { colors } from '@/lib/theme';
import type { CatalogProductList } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type Words = readonly [string, string, string];
const CUTS: readonly (readonly [number, Words])[] = [
  [0, ['Toutes', 'الكل', 'All']],
  [10, ['−10 % et plus', '‎−10 % فأكثر', '−10 % or more']],
  [25, ['−25 % et plus', '‎−25 % فأكثر', '−25 % or more']],
  [50, ['−50 % et plus', '‎−50 % فأكثر', '−50 % or more']],
];
const ENDS: readonly (readonly [number | undefined, Words])[] = [
  [undefined, ['Fin : peu importe', 'ينتهي: أي وقت', 'Ends: any time']],
  [24, ['Aujourd’hui', 'اليوم', 'Today']],
  [24 * 7, ['Cette semaine', 'هذا الأسبوع', 'This week']],
];
const SORTS: readonly (readonly [PromoSort, Words])[] = [
  ['ending', ['Se terminent bientôt', 'ينتهي قريباً', 'Ending soon']],
  ['percent', ['Plus grosse remise', 'أكبر تخفيض', 'Biggest cut']],
  ['saving', ['Plus d’économie', 'أكبر توفير', 'Biggest saving']],
  ['price', ['Prix croissant', 'السعر تصاعدياً', 'Lowest price']],
];

/**
 * « Promotions » (canvas AUSBq5b2AN5nG175oMzi8v), as on the website: every running price
 * promotion, filtered by real cut and real end, four sorts.
 */
export default function FlashScreen() {
  const { locale } = useI18n();
  const [minPercent, setMinPercent] = useState(0);
  const [endsWithinHours, setEndsWithinHours] = useState<number | undefined>(undefined);
  const [sort, setSort] = useState<PromoSort>('ending');
  const flash = useRequest('flash:all', () =>
    api<CatalogProductList>('/api/v1/catalog/products?promo=true&limit=100'),
  );
  const all = flash.data?.items ?? [];
  const items = listPromotions(all, {
    sort,
    minPercent,
    ...(endsWithinHours === undefined ? {} : { endsWithinHours }),
  });
  const chip = (key: string, label: Words, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{say(locale, label)}</Text>
    </Pressable>
  );
  const row = (children: ReactNode) => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {children}
    </ScrollView>
  );
  return (
    <Screen refreshing={flash.loading && !!flash.data} onRefresh={() => void flash.reload()}>
      <View style={styles.head}>
        {/* Not with an empty list: that one shows the empty message alone. */}
        {items.length > 0 ? <Fennou variant="discounts" size={72} /> : null}
        <Text style={text.title} accessibilityRole="header">
          {say(locale, ['Promotions', 'العروض', 'Deals'])}
        </Text>
      </View>
      <LoadState
        loading={flash.loading && !flash.data}
        error={flash.data ? undefined : flash.error}
        onRetry={() => void flash.reload()}
      />
      {all.length > 0 ? (
        <View style={styles.filters}>
          {row(
            CUTS.map(([value, label]) =>
              chip(`cut-${value}`, label, minPercent === value, () => setMinPercent(value)),
            ),
          )}
          {row(
            ENDS.map(([value, label]) =>
              chip(`end-${value ?? 'any'}`, label, endsWithinHours === value, () =>
                setEndsWithinHours(value),
              ),
            ),
          )}
          {row(
            SORTS.map(([value, label]) =>
              chip(`sort-${value}`, label, sort === value, () => setSort(value)),
            ),
          )}
        </View>
      ) : null}
      {flash.data && items.length === 0 ? (
        <Empty
          icon="flash-outline"
          text={
            all.length > 0
              ? say(locale, [
                  'Aucune promotion avec ces filtres.',
                  'لا توجد عروض بهذه التصفية.',
                  'No deals with these filters.',
                ])
              : say(locale, [
                  'Aucune promotion en ce moment.',
                  'لا توجد عروض حاليًا.',
                  'No deals right now.',
                ])
          }
        />
      ) : null}
      <View style={styles.grid}>
        {items.map((product) => (
          <View key={product.id} style={styles.cell}>
            <ProductCard product={product} />
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  filters: { gap: 8 },
  row: { gap: 8, paddingEnd: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  chipTextOn: { color: '#fff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '47%' },
});
