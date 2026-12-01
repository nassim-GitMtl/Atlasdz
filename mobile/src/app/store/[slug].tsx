import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { ProductCard } from '@/components/product-card';
import { RatingLine, ReviewItem } from '@/components/reviews';
import { Photo } from '@/components/photo';
import { SellerLegal } from '@/components/seller-legal';
import { VerifiedBadge } from '@/components/verified-badge';
import { Button, Card, Empty, LoadState, Notice, text } from '@/components/ui';
import { api } from '@/lib/api';
import { imageUri, shareLink } from '@/lib/config';
import { fill, formatDate, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors, gap } from '@/lib/theme';
import type { CatalogProductList, CatalogSeller, ReviewPage } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** A seller's shop: presentation and the products they offer. */
export default function StoreScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, locale } = useI18n();
  const seller = useRequest(`seller:${slug}`, () =>
    api<CatalogSeller>(`/api/v1/catalog/sellers/${encodeURIComponent(slug)}`),
  );
  const products = useRequest(`seller-products:${slug}`, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?seller=${encodeURIComponent(slug)}&limit=100`,
    ),
  );
  const reviews = useRequest(`reviews:seller:${slug}`, () =>
    api<ReviewPage>(`/api/v1/catalog/sellers/${encodeURIComponent(slug)}/reviews`),
  );
  // The same message as a product: the store name and its shop page in the reader's language.
  const share = () =>
    void Share.share({
      message: fill(t.product.shareText, {
        title: seller.data?.name ?? '',
        url: shareLink(`/store/${slug}`, locale),
      }),
    });
  const reload = () => {
    void seller.reload();
    void products.reload();
    void reviews.reload();
  };

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      columnWrapperStyle={styles.row}
      numColumns={2}
      data={products.data?.items ?? []}
      keyExtractor={(product) => product.id}
      renderItem={({ item }) => <ProductCard product={item} />}
      refreshControl={
        <RefreshControl refreshing={seller.loading && !!seller.data} onRefresh={reload} />
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen
            options={{
              title: seller.data?.name ?? '',
              headerRight: seller.data
                ? () => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t.common.share}
                      onPress={share}
                      hitSlop={10}
                      style={styles.headerButton}
                    >
                      <Ionicons name="share-outline" size={23} color={colors.olive} />
                    </Pressable>
                  )
                : undefined,
            }}
          />
          <LoadState
            loading={seller.loading && !seller.data}
            error={seller.data ? undefined : seller.error}
            onRetry={reload}
          />
          {seller.data ? (
            <Card>
              <View style={styles.identity}>
                {seller.data.logoUrl ? (
                  <Photo uri={imageUri(seller.data.logoUrl, 'small')} style={styles.logo} />
                ) : null}
                <Text style={[text.title, styles.name]}>{seller.data.name}</Text>
              </View>
              <VerifiedBadge verifiedAt={seller.data.verifiedAt} detailed />
              {reviews.data ? <RatingLine summary={reviews.data.summary} /> : null}
              <Text style={text.muted}>{t.store.about}</Text>
              <Text style={text.body}>{localized(seller.data.description, locale)}</Text>
              {seller.data.legal ? (
                <SellerLegal legal={seller.data.legal} note={t.register.legalShown} />
              ) : null}
              {seller.data.holidayUntil ? (
                <Notice tone="info">
                  {fill(t.store.holiday, { date: formatDate(seller.data.holidayUntil, locale) })}
                </Notice>
              ) : null}
            </Card>
          ) : null}
          {reviews.data && reviews.data.summary.count > 0 ? (
            <>
              <Text style={text.heading}>{t.reviews.title}</Text>
              {reviews.data.items.slice(0, 2).map((review) => (
                <ReviewItem key={review.id} review={review} showProduct />
              ))}
              <Button
                label={fill(t.reviews.seeAll, { n: reviews.data.summary.count })}
                variant="secondary"
                onPress={() => router.push(`/reviews/${slug}?kind=seller`)}
              />
            </>
          ) : null}
          {products.data ? <Text style={text.heading}>{t.store.products}</Text> : null}
        </View>
      }
      ListEmptyComponent={
        products.data ? <Empty icon="storefront-outline" text={t.store.empty} /> : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: colors.line },
  name: { flex: 1 },
  list: { flex: 1, backgroundColor: colors.cream },
  content: { padding: gap, gap: 12, paddingBottom: 40 },
  row: { gap: 12 },
  header: { gap: 12 },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
