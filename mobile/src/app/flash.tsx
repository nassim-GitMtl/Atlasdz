import { StyleSheet, View } from 'react-native';

import { ProductCard } from '@/components/product-card';
import { Text } from '@/components/text';
import { Empty, LoadState, Screen, text } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import type { CatalogProductList } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Ventes flash » (owner, 2026-12-18): promotions in stock ending within 48 hours, soonest first. */
export default function FlashScreen() {
  const { locale } = useI18n();
  const flash = useRequest('flash:all', () =>
    api<CatalogProductList>('/api/v1/catalog/products?flash=true&limit=48'),
  );
  const items = flash.data?.items ?? [];
  return (
    <Screen refreshing={flash.loading && !!flash.data} onRefresh={() => void flash.reload()}>
      <Text style={text.title} accessibilityRole="header">
        {say(locale, ['Ventes flash', 'تخفيضات خاطفة', 'Flash sales'])}
      </Text>
      <LoadState
        loading={flash.loading && !flash.data}
        error={flash.data ? undefined : flash.error}
        onRetry={() => void flash.reload()}
      />
      {flash.data && items.length === 0 ? (
        <Empty
          icon="flash-outline"
          text={say(locale, [
            'Aucune vente flash en ce moment.',
            'لا توجد تخفيضات خاطفة حاليًا.',
            'No flash sales right now.',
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { width: '47%' },
});
