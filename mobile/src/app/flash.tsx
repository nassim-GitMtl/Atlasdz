import { StyleSheet, View } from 'react-native';

import { Fennou } from '@/components/fennou';
import { ProductCard } from '@/components/product-card';
import { Text } from '@/components/text';
import { Empty, LoadState, Screen, text } from '@/components/ui';
import { api } from '@/lib/api';
import { byEndingSoon } from '@/lib/promotion';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import type { CatalogProductList } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Promotions » (owner, 2026-12-23): every running price promotion, the soonest end first. */
export default function FlashScreen() {
  const { locale } = useI18n();
  const flash = useRequest('flash:all', () =>
    api<CatalogProductList>('/api/v1/catalog/products?promo=true&limit=48'),
  );
  const items = byEndingSoon(flash.data?.items ?? []);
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
      {flash.data && items.length === 0 ? (
        <Empty
          icon="flash-outline"
          text={say(locale, [
            'Aucune promotion en ce moment.',
            'لا توجد عروض حاليًا.',
            'No deals right now.',
          ])}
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '47%' },
});
