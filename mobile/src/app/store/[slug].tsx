import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { formatRating } from '@/lib/reviews';
import { Ionicons } from '@expo/vector-icons';
import { ShopWhatsapp } from '@/components/shop-whatsapp';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { useState } from 'react';
import { Text } from '@/components/text';

import { BlockShopDialog } from '@/components/content-menu';
import { ProductCard } from '@/components/product-card';
import { RatingLine, PublicReviewItem } from '@/components/reviews';
import { Photo } from '@/components/photo';
import { VerifiedBadge } from '@/components/verified-badge';
import { Button, Card, Empty, LoadState, Notice, text } from '@/components/ui';
import { api } from '@/lib/api';
import { imageUri, shareLink } from '@/lib/config';
import { fill, formatDate, localized } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { colors, gap } from '@/lib/theme';
import type { CatalogProductList, CatalogSeller, ReviewPage } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { shopSocials } from '@/lib/socials';

/** A seller's shop: presentation and the products they offer. */
export default function StoreScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, locale } = useI18n();
  const session = useSession();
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
  // The shop's own rating by its clients (owner, 2026-12-18).
  const shopRating = useRequest(`shop-rating:${slug}`, () =>
    api<{ average: number | null; count: number }>(
      `/api/v1/catalog/sellers/${encodeURIComponent(slug)}/rating`,
    ),
  );
  // The same message as a product: the store name and its shop page in the reader's language.
  const share = () =>
    void Share.share({
      message: fill(t.product.shareText, {
        title: seller.data?.name ?? '',
        url: shareLink(`/store/${slug}`, locale),
      }),
    });
  const hidden = useHidden();
  const [blocking, setBlocking] = useState(false);
  const blockedEntry = hidden.data?.sellers.find((s) => s.sellerId === seller.data?.id);
  const blocked = blockedEntry !== undefined;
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
      data={blocked ? [] : (products.data?.items ?? [])}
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
                    <View style={styles.headerActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t.common.share}
                        onPress={share}
                        hitSlop={10}
                        style={styles.headerButton}
                      >
                        <Ionicons name="share-outline" size={23} color="#fff" />
                      </Pressable>
                      {blocked ? null : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t.moderation.blockShop}
                          onPress={() =>
                            hidden.enabled ? setBlocking(true) : router.push('/login')
                          }
                          hitSlop={10}
                          style={styles.headerButton}
                        >
                          <Ionicons name="ellipsis-horizontal" size={23} color="#fff" />
                        </Pressable>
                      )}
                    </View>
                  )
                : undefined,
            }}
          />
          {seller.data ? (
            <BlockShopDialog
              sellerId={seller.data.id}
              name={seller.data.name}
              open={blocking}
              onClose={() => setBlocking(false)}
            />
          ) : null}
          {blocked && blockedEntry ? <Notice tone="info">{t.moderation.blocked}</Notice> : null}
          {seller.data && !blocked ? <ShopWhatsapp number={seller.data.whatsapp} /> : null}
          {seller.data && !blocked && session.actor !== 'seller' ? (
            <FollowShop slug={slug} />
          ) : null}
          {seller.data && !blocked && session.actor !== 'seller' ? (
            // Ask the shop before ordering (owner, 2026-12-18).
            <Button
              label={say(locale, ['Écrire à la boutique', 'راسل المتجر', 'Message the shop'])}
              variant="secondary"
              onPress={() =>
                session.status === 'signedIn'
                  ? router.push({ pathname: '/messages/chat', params: { shop: slug } })
                  : router.push('/login')
              }
            />
          ) : null}
          {blocked && blockedEntry ? (
            <Button
              label={t.moderation.unblock}
              variant="secondary"
              onPress={() => void hidden.unblock(blockedEntry.blockId)}
            />
          ) : null}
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
              {shopRating.data && shopRating.data.average !== null ? (
                <Text style={text.muted}>
                  {t.reviews.shopLine} · {formatRating(shopRating.data.average, locale)} ★ (
                  {shopRating.data.count})
                </Text>
              ) : null}
              {reviews.data ? <RatingLine summary={reviews.data.summary} /> : null}
              <Text style={text.muted}>{t.store.about}</Text>
              <Text style={text.body}>{localized(seller.data.description, locale)}</Text>
              <ShopSocials socials={seller.data.socials} />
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
                <PublicReviewItem key={review.id} review={review} showProduct />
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

/** « Suivre » a shop (owner, 2026-12-18); signed-out visitors are sent to sign in. */
function FollowShop({ slug }: { readonly slug: string }) {
  const { locale } = useI18n();
  const session = useSession();
  const customer = session.status === 'signedIn' && session.actor === 'customer';
  const follows = useRequest(customer ? 'follows' : null, () =>
    session.request<{ items: { shop: { slug: string } }[] }>('/api/v1/follows'),
  );
  const [busy, setBusy] = useState(false);
  const following = follows.data?.items.some((item) => item.shop.slug === slug) ?? false;
  async function toggle() {
    if (!customer) {
      router.push('/login');
      return;
    }
    setBusy(true);
    try {
      await session.request(`/api/v1/follows/${encodeURIComponent(slug)}`, {
        method: following ? 'DELETE' : 'PUT',
        ...(following ? {} : { body: {} }),
      });
      await follows.reload();
    } catch {
      // Unchanged: the button keeps its state.
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      label={
        following
          ? say(locale, ['Suivie ✓', 'متابَع ✓', 'Following ✓'])
          : say(locale, ['Suivre la boutique', 'تابع المتجر', 'Follow the shop'])
      }
      variant={following ? 'secondary' : 'primary'}
      busy={busy}
      onPress={() => void toggle()}
    />
  );
}

const SOCIAL_ICONS = {
  instagram: 'logo-instagram',
  facebook: 'logo-facebook',
  tiktok: 'logo-tiktok',
} as const;

/** « Retrouvez la boutique »: only the networks the shop filled in, as on the site. */
function ShopSocials({ socials }: { readonly socials: CatalogSeller['socials'] }) {
  const { locale } = useI18n();
  const list = shopSocials(socials);
  if (list.length === 0) return null;
  return (
    <View style={styles.socials}>
      <Text style={text.muted}>
        {say(locale, ['Retrouvez la boutique', 'تابع المتجر على', 'Find the shop on'])}
      </Text>
      <View style={styles.socialRow}>
        {list.map((social) => (
          <Pressable
            key={social.network}
            accessibilityRole="link"
            accessibilityLabel={social.name}
            style={({ pressed }) => [styles.social, pressed && styles.socialPressed]}
            onPress={() => void Linking.openURL(social.url)}
          >
            <Ionicons name={SOCIAL_ICONS[social.network]} size={18} color={colors.navy} />
            <Text style={styles.socialText}>{social.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  socials: { gap: 8 },
  socialRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  social: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  socialPressed: { backgroundColor: colors.soft },
  socialText: { color: colors.navy, fontWeight: '700' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: colors.line },
  name: { flex: 1 },
  list: { flex: 1, backgroundColor: colors.cream },
  content: { padding: gap, gap: 12, paddingBottom: 40 },
  row: { gap: 12 },
  header: { gap: 12 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
});
