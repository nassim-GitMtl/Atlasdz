import { router } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { SummaryCard } from '@/components/product-card';
import { Button, Empty, LoadState } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useCurrentProducts, useLibrary } from '@/lib/library';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors, gap } from '@/lib/theme';

/**
 * Favorites kept on this phone, shown with today's catalogue price; products no longer on sale
 * are left out (they come back if a seller offers them again).
 */
export default function FavoritesScreen() {
  const { t, locale } = useI18n();
  const { favorites } = useLibrary();
  const session = useSession();
  const current = useCurrentProducts(favorites);
  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      columnWrapperStyle={styles.row}
      numColumns={2}
      data={current.items ?? []}
      keyExtractor={(item) => item.slug}
      renderItem={({ item }) => <SummaryCard item={item} />}
      // The lists kept on the account (owner, 2026-12-18).
      ListHeaderComponent={
        session.actor === 'seller' ? undefined : (
          <View style={styles.links}>
            <Button
              label={say(locale, ['Mes listes', 'قوائمي', 'My lists'])}
              variant="secondary"
              onPress={() => router.push('/lists')}
            />
            <Button
              label={say(locale, ['Boutiques suivies', 'المتاجر المتابَعة', 'Followed shops'])}
              variant="secondary"
              onPress={() => router.push('/following')}
            />
          </View>
        )
      }
      refreshControl={
        <RefreshControl
          refreshing={current.loading && current.items !== null}
          onRefresh={() => void current.reload()}
        />
      }
      ListEmptyComponent={
        current.items === null ? (
          <LoadState
            loading={current.loading}
            error={current.error}
            onRetry={() => void current.reload()}
          />
        ) : (
          <Empty icon="heart-outline" text={t.favorites.empty} />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.cream },
  content: { padding: gap, gap: 12, paddingBottom: 40 },
  row: { gap: 12 },
  links: { gap: 8, marginBottom: 4 },
});
