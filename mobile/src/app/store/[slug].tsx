import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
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
import { shopInitials } from '@/components/shop-mark';
import { VerifiedBadge } from '@/components/verified-badge';
import { Button, Card, Empty, LoadState, Notice, text } from '@/components/ui';
import { api } from '@/lib/api';
import { imageUri, shareLink } from '@/lib/config';
import { fill, formatDate, localized } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { formatRating } from '@/lib/reviews';
import { colors, gap } from '@/lib/theme';
import type { CatalogProductList, CatalogSeller, Locale, ReviewPage } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { shopSocials } from '@/lib/socials';
import { storeChips } from '@/lib/store-chips';

type Tab = 'products' | 'about' | 'reviews';

/**
 * A seller's shop (owner's template « Clean Seller Header », 2026-12-22, as on the site): cover,
 * logo with the tick when staff verified it, real figures only, the shop's networks, « Suivre »
 * and « Écrire », then Produits / À propos / Avis.
 */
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
  const followers = useRequest(`followers:${slug}`, () =>
    api<{ count: number }>(`/api/v1/catalog/sellers/${encodeURIComponent(slug)}/followers`),
  );
  const [tab, setTab] = useState<Tab>('products');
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
    void shopRating.reload();
    void followers.reload();
  };
  const shop = seller.data;
  const items = products.data?.items ?? [];
  const reviewCount = reviews.data?.summary.count ?? 0;
  const visitor = session.actor !== 'seller';
  const chips = shop
    ? storeChips(
        {
          products: items.length,
          shopRating: shopRating.data,
          itemRating: reviews.data?.summary,
          deliveryWilayas: shop.deliveryWilayas,
          followers: followers.data?.count,
        },
        locale,
      )
    : [];
  const tabs: { key: Tab; label: string; count?: number }[] = [
    {
      key: 'products',
      label: say(locale, ['Produits', 'المنتجات', 'Products']),
      count: items.length,
    },
    { key: 'about', label: say(locale, ['À propos', 'حول المتجر', 'About']) },
    {
      key: 'reviews',
      label: say(locale, ['Avis', 'التقييمات', 'Reviews']),
      ...(reviewCount > 0 ? { count: reviewCount } : {}),
    },
  ];

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      columnWrapperStyle={styles.row}
      numColumns={2}
      data={blocked || tab !== 'products' ? [] : items}
      keyExtractor={(product) => product.id}
      renderItem={({ item }) => <ProductCard product={item} />}
      refreshControl={
        <RefreshControl refreshing={seller.loading && !!seller.data} onRefresh={reload} />
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen
            options={{
              title: shop?.name ?? '',
              headerRight: shop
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
                      {blocked || !visitor ? null : (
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
          {shop ? (
            <BlockShopDialog
              sellerId={shop.id}
              name={shop.name}
              open={blocking}
              onClose={() => setBlocking(false)}
            />
          ) : null}
          <LoadState
            loading={seller.loading && !shop}
            error={shop ? undefined : seller.error}
            onRetry={reload}
          />
          {shop ? (
            <View style={styles.storeCard}>
              <View style={styles.cover} />
              <View style={styles.storeBody}>
                <View style={styles.logoWrap}>
                  {shop.logoUrl ? (
                    <Photo uri={imageUri(shop.logoUrl, 'small')} style={styles.logo} />
                  ) : (
                    <View style={[styles.logo, styles.logoInitials]}>
                      <Text style={styles.logoInitialsText}>{shopInitials(shop.name)}</Text>
                    </View>
                  )}
                  {shop.verifiedAt ? (
                    <View style={styles.tick}>
                      <Ionicons name="checkmark" size={13} color="#fff" />
                    </View>
                  ) : null}
                </View>
                <Text style={styles.eyebrow}>{say(locale, ['Boutique', 'متجر', 'Shop'])}</Text>
                <Text style={styles.storeName} accessibilityRole="header">
                  {shop.name}
                </Text>
                <View style={styles.chips}>
                  {chips.map((chip) => (
                    <Text key={chip.key} style={[styles.chip, chip.star && styles.chipStar]}>
                      {chip.label}
                    </Text>
                  ))}
                </View>
                <VerifiedBadge verifiedAt={shop.verifiedAt} />
                <ShopSocials socials={shop.socials} />
                {!blocked && visitor ? (
                  <View style={styles.actions}>
                    <View style={styles.action}>
                      <FollowShop slug={slug} onChange={() => void followers.reload()} />
                    </View>
                    <View style={styles.action}>
                      {/* Ask the shop before ordering (owner, 2026-12-18). */}
                      <Button
                        label={say(locale, ['Écrire', 'راسل المتجر', 'Message'])}
                        variant="secondary"
                        onPress={() =>
                          session.status === 'signedIn'
                            ? router.push({ pathname: '/messages/chat', params: { shop: slug } })
                            : router.push('/login')
                        }
                      />
                    </View>
                  </View>
                ) : null}
                {!blocked ? <ShopWhatsapp number={shop.whatsapp} /> : null}
              </View>
              {blocked ? null : (
                <View style={styles.tabs} accessibilityRole="tablist">
                  {tabs.map((item) => {
                    const on = tab === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        onPress={() => setTab(item.key)}
                        style={[styles.tab, on && styles.tabOn]}
                      >
                        <Text style={[styles.tabText, on && styles.tabTextOn]}>{item.label}</Text>
                        {item.count !== undefined ? (
                          <Text style={[styles.tabCount, on && styles.tabCountOn]}>
                            {item.count}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}
          {blocked && blockedEntry ? <Notice tone="info">{t.moderation.blocked}</Notice> : null}
          {blocked && blockedEntry ? (
            <Button
              label={t.moderation.unblock}
              variant="secondary"
              onPress={() => void hidden.unblock(blockedEntry.blockId)}
            />
          ) : null}
          {shop?.holidayUntil ? (
            <Notice tone="info">
              {fill(t.store.holiday, { date: formatDate(shop.holidayUntil, locale) })}
            </Notice>
          ) : null}
          {shop && !blocked && tab === 'about' ? <AboutShop shop={shop} locale={locale} /> : null}
          {shop && !blocked && tab === 'reviews' ? (
            <View style={styles.header}>
              {shopRating.data && shopRating.data.average !== null ? (
                <Text style={text.muted}>
                  {t.reviews.shopLine} · {formatRating(shopRating.data.average, locale)} ★ (
                  {shopRating.data.count})
                </Text>
              ) : null}
              {reviews.data && reviewCount > 0 ? (
                <>
                  <RatingLine summary={reviews.data.summary} />
                  {reviews.data.items.slice(0, 5).map((review) => (
                    <PublicReviewItem key={review.id} review={review} showProduct />
                  ))}
                  <Button
                    label={fill(t.reviews.seeAll, { n: reviewCount })}
                    variant="secondary"
                    onPress={() => router.push(`/reviews/${slug}?kind=seller`)}
                  />
                </>
              ) : (
                <Empty
                  icon="star-outline"
                  text={say(locale, [
                    'Pas encore d’avis sur cette boutique.',
                    'لا توجد تقييمات لهذا المتجر بعد.',
                    'No reviews for this shop yet.',
                  ])}
                />
              )}
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        products.data && !blocked && tab === 'products' ? (
          <Empty icon="storefront-outline" text={t.store.empty} />
        ) : undefined
      }
    />
  );
}

const REGISTER_KINDS = {
  COMMERCE: ['Registre du commerce', 'السجل التجاري', 'Commerce register'],
  ARTISAN: ['Carte d’artisan', 'بطاقة الحرفي', 'Craftsman card'],
  AUTO_ENTREPRENEUR: [
    'Carte d’auto-entrepreneur',
    'بطاقة المقاول الذاتي',
    'Auto-entrepreneur card',
  ],
} as const;

/** « À propos »: the presentation, the tick's meaning and the legal mentions, as on the site. */
function AboutShop({ shop, locale }: { readonly shop: CatalogSeller; readonly locale: Locale }) {
  const legal = shop.legal;
  // Phone and e-mail open the phone or the mail app; numbers read left to right.
  const rows: { label: string; value: string; open?: string; ltr?: boolean }[] = legal
    ? [
        {
          label: say(locale, [
            'Nom ou raison sociale',
            'الاسم أو التسمية التجارية',
            'Name or company name',
          ]),
          value: legal.legalName,
        },
        {
          label: say(locale, REGISTER_KINDS[legal.registerKind]),
          value: legal.registerNumber,
          ltr: true,
        },
        {
          label: say(locale, ['NIF', 'رقم التعريف الجبائي', 'Tax ID (NIF)']),
          value: legal.taxId,
          ltr: true,
        },
        { label: say(locale, ['Adresse', 'العنوان', 'Address']), value: legal.address },
        {
          label: say(locale, ['Téléphone', 'الهاتف', 'Phone']),
          value: legal.phone,
          open: `tel:${legal.phone}`,
          ltr: true,
        },
        {
          label: say(locale, ['E-mail', 'البريد الإلكتروني', 'Email']),
          value: legal.email,
          open: `mailto:${legal.email}`,
          ltr: true,
        },
      ]
    : [];
  return (
    <Card>
      <Text style={text.body}>{localized(shop.description, locale)}</Text>
      <VerifiedBadge verifiedAt={shop.verifiedAt} detailed />
      {rows.length > 0 ? (
        <View style={styles.legal}>
          <Text style={styles.legalTitle}>
            {say(locale, [
              'Informations légales du vendeur',
              'المعلومات القانونية للبائع',
              'Seller legal information',
            ])}
          </Text>
          {rows.map((row) => (
            <View key={row.label} style={styles.legalRow}>
              <Text style={styles.legalLabel}>{row.label}</Text>
              <Text
                selectable
                style={[styles.legalValue, row.ltr && styles.ltr, row.open && styles.legalLink]}
                {...(row.open
                  ? {
                      accessibilityRole: 'link' as const,
                      onPress: () => void Linking.openURL(row.open ?? ''),
                    }
                  : {})}
              >
                {row.value}
              </Text>
            </View>
          ))}
          <Text style={text.muted}>
            {say(locale, [
              'Informations déclarées par le vendeur (loi 18-05 relative au commerce électronique).',
              'معلومات صرّح بها البائع (القانون 18-05 المتعلق بالتجارة الإلكترونية).',
              'Information declared by the seller (Algerian e-commerce law 18-05).',
            ])}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

/** « Suivre » a shop (owner, 2026-12-18); signed-out visitors are sent to sign in. */
function FollowShop({ slug, onChange }: { readonly slug: string; readonly onChange: () => void }) {
  const { locale } = useI18n();
  const session = useSession();
  const customer = session.status === 'signedIn' && session.actor === 'customer';
  const follows = useRequest(customer ? 'follows' : null, () =>
    session.request<{ items: { shop: { slug: string } }[] }>('/api/v1/follows'),
  );
  // The button changes at once; back as it was if the server says no (owner, 2026-12-23).
  const [shown, setShown] = useState<boolean | null>(null);
  const following = follows.data?.items.some((item) => item.shop.slug === slug) ?? false;
  const on = shown ?? following;
  async function toggle() {
    if (!customer) {
      router.push('/login');
      return;
    }
    if (shown !== null) return; // One change at a time.
    setShown(!following);
    try {
      await session.request(`/api/v1/follows/${encodeURIComponent(slug)}`, {
        method: following ? 'DELETE' : 'PUT',
        ...(following ? {} : { body: {} }),
      });
      await follows.reload();
      onChange();
    } catch {
      // Back as it was: the button shows the server's state again.
    } finally {
      setShown(null);
    }
  }
  return (
    <Button
      label={
        on
          ? say(locale, ['Suivie ✓', 'متابَع ✓', 'Following ✓'])
          : say(locale, ['Suivre', 'تابع المتجر', 'Follow'])
      }
      variant={on ? 'secondary' : 'primary'}
      onPress={() => void toggle()}
    />
  );
}

const SOCIAL_ICONS = {
  instagram: { name: 'logo-instagram', color: '#d6249f' },
  facebook: { name: 'logo-facebook', color: '#1877f2' },
  tiktok: { name: 'logo-tiktok', color: '#111111' },
} as const;

/** « Retrouvez la boutique »: only the networks the shop filled in, as on the site. */
function ShopSocials({ socials }: { readonly socials: CatalogSeller['socials'] }) {
  const { locale } = useI18n();
  const list = shopSocials(socials);
  if (list.length === 0) return null;
  return (
    <View style={styles.socials}>
      <Text style={styles.socialsTitle}>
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
            <Ionicons
              name={SOCIAL_ICONS[social.network].name}
              size={18}
              color={SOCIAL_ICONS[social.network].color}
            />
            <Text style={styles.socialText}>{social.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.cream },
  content: { padding: gap, gap: 12, paddingBottom: 40 },
  row: { gap: 12 },
  header: { gap: 12 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  storeCard: {
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  cover: { height: 92, backgroundColor: '#14213d' },
  storeBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  logoWrap: { width: 84, height: 84, marginTop: -42, marginBottom: 4 },
  logo: {
    width: 84,
    height: 84,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#ffffff',
  },
  logoInitials: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft },
  logoInitialsText: { fontSize: 30, fontWeight: '800', color: colors.primary },
  tick: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 12, fontWeight: '800', color: '#c2410c' },
  storeName: { fontSize: 24, fontWeight: '800', color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    color: '#334155',
    fontSize: 12,
    fontWeight: '700',
  },
  chipStar: { backgroundColor: '#fff7e6', color: '#8a5a00' },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  action: { flex: 1 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabOn: { borderBottomColor: colors.primary },
  tabText: { fontSize: 14, fontWeight: '700', color: colors.muted },
  tabTextOn: { color: colors.primary },
  tabCount: {
    overflow: 'hidden',
    minWidth: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: '#f1f5f9',
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  tabCountOn: { backgroundColor: colors.soft, color: colors.primary },
  socials: { gap: 6, marginTop: 2 },
  socialsTitle: { fontSize: 12, fontWeight: '700', color: colors.muted },
  socialRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  social: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  socialPressed: { backgroundColor: colors.soft },
  socialText: { color: colors.ink, fontWeight: '700' },
  legal: { gap: 8, marginTop: 4 },
  legalTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  legalRow: { gap: 2 },
  legalLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  legalValue: { fontSize: 15, color: colors.ink },
  ltr: { writingDirection: 'ltr' },
  legalLink: { color: colors.primary, fontWeight: '700' },
});
