import { FennouRefreshing, FennouSeason, HIDDEN_SPINNER } from '@/components/fennou';
import { ImportHero } from '@/components/ad-hero';
import { CategoryBar } from '@/components/category-bar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/text';

import { Photo } from '@/components/photo';
import { ProductCard } from '@/components/product-card';
import { Button, Checkbox, Empty, Field, LoadState, Segmented, text } from '@/components/ui';
import {
  FAST_HANDLING_DAYS,
  filterParams,
  parsePriceBound,
  TOGGLES,
  type Toggle,
} from '@/lib/price-filter';
import { CommuneFilter } from '@/components/commune-filter';
import { CommuneSheet, useHomeCommune } from '@/components/commune-sheet';
import { CartReminderPopup } from '@/components/cart-reminder-popup';
import { HomeBanners } from '@/components/home-banners';
import { ImportCard } from '@/components/import-card';
import { SponsoredRow } from '@/components/sponsored-row';
import { useSponsored } from '@/lib/sponsored';
import { HeaderActions } from '@/components/space-pill';
import type { Place } from '@/components/place-picker';
import { SearchSuggestions } from '@/components/search-suggestions';
import { api } from '@/lib/api';
import { useHidden } from '@/lib/hidden';
import { summarize, type SortMode } from '@/lib/collections';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import { bestOffer, favouriteCategory, homeSlides, SMALL_PRICE_MINOR } from '@/lib/home-feed';
import { onHomePress } from '@/lib/home-press';
import { useI18n } from '@/lib/i18n';
import { byEndingSoon } from '@/lib/promotion';
import { onListScroll } from '@/lib/tab-bar-scroll';
import { useCurrentProducts, useLibrary } from '@/lib/library';
import { NotificationBell } from '@/components/notification-center';
import { say } from '@/lib/notification-copy';
import { colors, gap } from '@/lib/theme';
import type { CatalogCategoryList, CatalogProduct, CatalogProductList } from '@/lib/types';
import { usePaged } from '@/lib/use-paged';
import { useRequest } from '@/lib/use-request';

const SERVER_SORT: Record<SortMode, string> = {
  relevance: 'recommended',
  priceAsc: 'price-asc',
  priceDesc: 'price-desc',
};
type ProductPage = CatalogProductList & { readonly nextCursor: string | null };

const TOGGLE_WORDS: Record<Toggle, readonly [string, string, string]> = {
  fast: [
    `Expédié en ${FAST_HANDLING_DAYS} jours max`,
    `يُشحن خلال ${FAST_HANDLING_DAYS} أيام كحد أقصى`,
    `Ships within ${FAST_HANDLING_DAYS} days`,
  ],
  free: ['Livraison gratuite', 'توصيل مجاني', 'Free delivery'],
  pickup: ['Retrait en point relais', 'الاستلام من نقطة التسليم', 'Pickup point'],
  promo: ['En promotion', 'في تخفيض', 'On sale'],
  ready: ['Masquer les précommandes', 'إخفاء الطلبات المسبقة', 'Hide pre-orders'],
  verified: ['Vendeur vérifié', 'بائع موثَّق', 'Verified seller'],
  stars: ['4 étoiles et plus', '4 نجوم فأكثر', '4 stars and up'],
};

export default function HomeScreen() {
  const { t, locale } = useI18n();
  const insets = useSafeAreaInsets();
  const library = useLibrary();
  // Recently viewed products with today's prices (never a price stored on the phone).
  const recent = useCurrentProducts(library.recent);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<SortMode>('relevance');
  // Stock and price filters: typed in the panel, applied together.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [priceDraft, setPriceDraft] = useState({ min: '', max: '' });
  const [filters, setFilters] = useState<{
    inStock: boolean;
    min?: number;
    max?: number;
    commune?: Place;
    brands: readonly string[];
    toggles: readonly Toggle[];
  }>({
    inStock: false,
    brands: [],
    toggles: [],
  });
  // Visible kind filter (owner, 2026-12-21): all, in stock only, or imports only; and small
  // prices (owner, 2026-12-23).
  const [kind, setKind] = useState<'all' | 'ready' | 'import' | 'small'>('all');
  const browsing = !query && !category && kind === 'all';
  const importShop = useRequest('import-shop', () =>
    api<{ shop: { slug: string; name: string } | null }>('/api/v1/catalog/import-shop'),
  );
  const activeFilters =
    filters.brands.length +
    filters.toggles.length +
    Number(filters.inStock) +
    Number(filters.min !== undefined) +
    Number(filters.max !== undefined) +
    Number(filters.commune !== undefined);

  // Every category with products on sale, and pages of products sorted by the API across the
  // whole catalogue (more load as the shopper scrolls).
  const categoryList = useRequest(`categories:${query}`, () =>
    api<CatalogCategoryList>(
      `/api/v1/catalog/categories${query ? `?${new URLSearchParams({ query })}` : ''}`,
    ),
  );
  const categoryItems = categoryList.data?.items ?? [];
  const categories = categoryItems.map(
    (item) => [item.slug, localized(item.title, locale)] as const,
  );
  const params = new URLSearchParams({ limit: '24', sort: SERVER_SORT[sort] });
  if (query) params.set('query', query);
  if (category) params.set('category', category);
  for (const [key, value] of Object.entries(filterParams(filters))) params.set(key, value);
  if (kind === 'ready') params.set('readyOnly', 'true');
  if (kind === 'import') params.set('importOnly', 'true');
  if (kind === 'small') {
    params.set('available', 'true');
    if (filters.max === undefined) params.set('maxPrice', String(SMALL_PRICE_MINOR));
  }
  const shown = usePaged<CatalogProduct, ProductPage>(params.toString(), async (cursor) => {
    const page = Number(cursor ?? '1');
    const list = await api<CatalogProductList>(
      `/api/v1/catalog/products?${params.toString()}&page=${page}`,
    );
    const total = list.total ?? list.items.length;
    return { ...list, nextCursor: page * (list.pageSize ?? 24) < total ? String(page + 1) : null };
  });
  const products = shown.items;
  // The « Marque » choices of every match; chosen brands stay listed even with no match.
  const brandChoices = [
    ...(shown.data?.brands ?? []),
    ...filters.brands
      .filter((name) => !(shown.data?.brands ?? []).some((item) => item.name === name))
      .map((name) => ({ name, count: 0 })),
  ];

  // Department cards (shop redesign R2, approved 2026-12-12): the four busiest categories, each
  // with four of its real products, as on the website's home page.
  const departments = [...categoryItems]
    .filter((item) => item.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount || a.slug.localeCompare(b.slug))
    .slice(0, 4);
  const tiles = useRequest(
    departments.length ? `tiles:${departments.map((item) => item.slug).join(',')}` : null,
    () =>
      Promise.all(
        departments.map((item) =>
          api<CatalogProductList>(`/api/v1/catalog/products?category=${item.slug}&limit=4`)
            .then((list) => ({ category: item, products: list.items }))
            .catch(() => ({ category: item, products: [] as CatalogProduct[] })),
        ),
      ),
  );
  // The running promotions, the soonest end first, right under the paid banners (owner,
  // 2026-12-23): real price cuts only. All of them are on their own page.
  const promos = useRequest('promotions', () =>
    api<CatalogProductList>('/api/v1/catalog/products?promo=true&limit=12'),
  );
  const hidden = useHidden();
  const deals = byEndingSoon(promos.data?.items ?? []).filter((item) =>
    bestOffer(item, hidden.sellerBlocked),
  );
  const promoCount = promos.data?.total ?? deals.length;
  // The top of the home: the shops' paid ads, accepted by the team.
  const ads = useSponsored('HOME');
  const importShopName = importShop.data?.shop?.name ?? null;
  const { slides, rest: otherAds } = homeSlides(ads, hidden.sellerBlocked);
  const imports = useRequest('home-imports', () =>
    api<CatalogProductList>('/api/v1/catalog/products?importOnly=true&limit=10'),
  );
  // « Petits prix » (owner, 2026-12-23): the cheapest products in stock, a fixed grid.
  const small = useRequest('small-prices', () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?available=true&sort=price-asc&maxPrice=${SMALL_PRICE_MINOR}&limit=6`,
    ),
  );
  const smallItems = small.data?.items ?? [];
  // « Pour vous » (owner, 2026-12-23): from the category this phone looks at most. Nothing is
  // sent about it, and nothing shows before the first products are seen.
  const liked = favouriteCategory(recent.products);
  const forYou = useRequest(liked ? `for-you-${liked.slug}` : null, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?category=${liked?.slug ?? ''}&available=true&limit=10`,
    ),
  );
  const list = useRef<FlatList<CatalogProduct>>(null);
  /** From a section of the home to its products, at the top of the page. */
  const browse = (open: () => void) => {
    open();
    list.current?.scrollToOffset({ offset: 0, animated: false });
  };
  // « Près de chez vous » (owner, 2026-12-19): from the commune kept on the phone or account.
  const [picking, setPicking] = useState(false);
  const [scrollY] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (event: { nativeEvent: { contentOffset: { y: number } } }) =>
          onListScroll(event.nativeEvent.contentOffset.y),
      }),
    [scrollY],
  );
  const [brandH, setBrandH] = useState(0);
  const [searchH, setSearchH] = useState(0);
  const commune = useHomeCommune();
  const home = commune.id;
  const nearFree = useRequest(home ? `near-free-${home}` : null, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?deliversTo=${home}&near=FREE_SHIPPING&limit=8`,
    ),
  );
  const nearShops = useRequest(home ? `near-shops-${home}` : null, () =>
    api<CatalogProductList>(`/api/v1/catalog/products?deliversTo=${home}&near=LOCAL_SHOPS&limit=8`),
  );
  // « Accueil »: the whole home again, from the top, renewed (owner, 2026-12-24).
  const goHome = useRef<() => void>(() => undefined);
  useEffect(() => {
    goHome.current = () => {
      setDraft('');
      setQuery('');
      setCategory(null);
      setKind('all');
      setSort('relevance');
      setFiltersOpen(false);
      setPriceDraft({ min: '', max: '' });
      setFilters({ inStock: false, brands: [], toggles: [] });
      list.current?.scrollToOffset({ offset: 0, animated: true });
      void shown.reload();
      void promos.reload();
      void small.reload();
      void imports.reload();
      void recent.reload();
      void nearFree.reload();
    };
  });
  useEffect(() => onHomePress(() => goHome.current()), []);
  const nearFreeItems = nearFree.data?.items ?? [];
  const nearRows = [
    {
      key: 'shops',
      title: say(locale, ['Boutiques de votre wilaya', 'متاجر ولايتك', 'Shops in your wilaya']),
      items: nearShops.data?.items ?? [],
    },
  ];

  // Amazon-style top: the logo row scrolls away, the search field stays
  // pinned under the clock (owner, 2026-12-19).
  const lift = scrollY.interpolate({
    inputRange: [-400, 0, Math.max(brandH + 12, 1)],
    outputRange: [400, 0, -(brandH + 12)],
    extrapolate: 'clamp',
  });
  const pinned = (
    <Animated.View style={[styles.pinned, { transform: [{ translateY: lift }] }]}>
      <View style={[styles.navy, { paddingTop: 8 }]}>
        <View
          style={styles.topBar}
          onLayout={(event) => setBrandH(event.nativeEvent.layout.height)}
        >
          <View style={styles.brand}>
            <Image
              source={require('../../../assets/mark.png')}
              style={styles.mark}
              accessible={false}
            />
            <View style={styles.brandText}>
              <Text style={styles.wordmark} accessibilityRole="header" numberOfLines={1}>
                atlas dz
              </Text>
              {/* « Livrer à » under the logo: beside it, small phones cut the name (2026-12-24). */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  commune.full
                    ? `${say(locale, ['Livrer à', 'التوصيل إلى', 'Deliver to'])} ${commune.full}`
                    : say(locale, ['Choisir ma commune', 'اختر بلديتي', 'Choose my commune'])
                }
                onPress={() => setPicking(true)}
                hitSlop={{ top: 6, bottom: 14, left: 44, right: 12 }}
                style={({ pressed }) => [styles.place, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="location" size={14} color={colors.amber} />
                <Text style={styles.placeText} numberOfLines={1}>
                  {commune.short ?? say(locale, ['Ma commune', 'بلديتي', 'My commune'])}
                </Text>
                <Ionicons name="chevron-down" size={13} color="#c7d0e6" />
              </Pressable>
            </View>
          </View>
          <View style={styles.topActions}>
            {/* The bell replaces the language switch, now in Account (owner, 2026-12-18). */}
            <HeaderActions compact bell={<NotificationBell />} />
          </View>
        </View>
        <View
          style={styles.search}
          onLayout={(event) => setSearchH(event.nativeEvent.layout.height)}
        >
          <TextInput
            accessibilityLabel={t.home.search}
            placeholder={t.home.search}
            placeholderTextColor={colors.muted}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => setQuery(draft.trim())}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {draft ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              onPress={() => {
                setDraft('');
                setQuery('');
              }}
              hitSlop={10}
              style={styles.searchClear}
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.home.search}
            onPress={() => setQuery(draft.trim())}
            style={styles.searchGo}
          >
            <Ionicons name="search" size={22} color={colors.amberInk} />
          </Pressable>
        </View>
        <SearchSuggestions text={draft} visible={draft.trim() !== query} />
      </View>
    </Animated.View>
  );

  const header = (
    <View style={styles.header}>
      <View style={{ height: 8 + brandH + 12 + searchH + 14 }} />
      {categories.length > 0 ? (
        <View style={styles.categories}>
          <CategoryBar
            categories={categoryItems}
            current={category}
            onChange={setCategory}
            locale={locale}
            tiles
            extras={[
              ...(deals.length > 0
                ? [
                    {
                      icon: 'pricetag' as const,
                      label: say(locale, ['Promos', 'عروض', 'Deals']),
                      background: '#ffe4e6',
                      ink: '#b3122c',
                      onPress: () => router.push('/flash'),
                    },
                  ]
                : []),
              {
                icon: 'airplane' as const,
                label: say(locale, ['Importation', 'استيراد', 'Import']),
                background: '#dfe6fb',
                ink: colors.navy,
                active: kind === 'import',
                onPress: () => setKind(kind === 'import' ? 'all' : 'import'),
              },
            ]}
          />
        </View>
      ) : null}
      <View style={styles.body}>
        <CommuneSheet forced={picking} onClose={() => setPicking(false)} />
        <FennouSeason locale={locale} />
        {browsing ? <HomeBanners slides={slides} /> : null}
        {browsing && deals.length > 0 ? (
          <View style={styles.block}>
            <Heading
              title={say(locale, ['Promos du moment', 'عروض الآن', 'Deals right now'])}
              more={`${say(locale, ['Tout voir', 'عرض الكل', 'See all'])} · ${promoCount}`}
              onMore={() => router.push('/flash')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.rail}
            >
              {deals.map((item) => (
                <ProductCard key={item.id} product={item} compact quick />
              ))}
            </ScrollView>
          </View>
        ) : null}
        {/* Free delivery comes right after the deals (owner, 2026-12-23). */}
        {browsing && nearFreeItems.length > 0 ? (
          <View style={styles.block}>
            <Heading
              title={say(locale, [
                'Livraison gratuite chez vous',
                'توصيل مجاني إليك',
                'Free delivery to you',
              ])}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.rail}
            >
              {nearFreeItems.map((item) => (
                <ProductCard key={item.id} product={item} compact quick />
              ))}
            </ScrollView>
          </View>
        ) : null}
        {browsing && liked && (forYou.data?.items.length ?? 0) > 1 ? (
          <View style={styles.block}>
            <Heading
              title={say(locale, ['Pour vous', 'مختارات لك', 'For you'])}
              why={`${say(locale, ['Parce que vous regardez', 'لأنك تتصفح', 'Because you look at'])} ${localized(liked.title, locale)}`}
              more={say(locale, ['Tout voir', 'عرض الكل', 'See all'])}
              onMore={() => browse(() => setCategory(liked.slug))}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.rail}
            >
              {(forYou.data?.items ?? []).map((item) => (
                <ProductCard key={item.id} product={item} compact quick />
              ))}
            </ScrollView>
          </View>
        ) : null}
        {browsing && smallItems.length >= 3 ? (
          <View style={styles.block}>
            <Heading
              title={say(locale, ['Petits prix', 'أسعار صغيرة', 'Small prices'])}
              more={say(locale, ['Moins de 2 000 DA', 'أقل من 2.000 د.ج', 'Under 2,000 DA'])}
              onMore={() => browse(() => setKind('small'))}
            />
            <View style={styles.smallGrid}>
              {smallItems.slice(0, smallItems.length >= 6 ? 6 : 3).map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="link"
                  accessibilityLabel={`${localized(item.title, locale)}, ${formatMoney(summarize(item).priceMinor, locale)}`}
                  onPress={() => router.push(`/product/${item.slug}`)}
                  style={styles.smallPart}
                >
                  <Photo uri={imageUri(item.imageUrl, 'small')} style={styles.smallImage} />
                  <Text style={styles.smallPrice}>
                    {formatMoney(summarize(item).priceMinor, locale)}
                  </Text>
                  <Text style={styles.smallName} numberOfLines={1}>
                    {localized(item.title, locale)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {browsing && (tiles.data ?? []).some(({ products: items }) => items.length > 1) ? (
          <View style={styles.block}>
            <Heading title={say(locale, ['Nos univers', 'أقسامنا', 'Our departments'])} />
            <View style={styles.universes}>
              {(tiles.data ?? [])
                .filter(({ products: items }) => items.length > 1)
                .map(({ category: item, products: items }, at) => (
                  <Pressable
                    key={item.slug}
                    accessibilityRole="button"
                    accessibilityLabel={localized(item.title, locale)}
                    onPress={() => browse(() => setCategory(item.slug))}
                    style={[
                      styles.universe,
                      { backgroundColor: UNIVERSE_TINTS[at % UNIVERSE_TINTS.length] },
                    ]}
                  >
                    <View style={styles.universeHead}>
                      <Text style={styles.universeName} numberOfLines={2}>
                        {localized(item.title, locale)}
                      </Text>
                      <Ionicons
                        name={locale === 'ar' ? 'chevron-back' : 'chevron-forward'}
                        size={18}
                        color={colors.amberInk}
                      />
                    </View>
                    <View style={styles.universeGrid}>
                      {items.slice(0, items.length >= 4 ? 4 : 2).map((product) => (
                        <View key={product.id} style={styles.universePart}>
                          <Photo
                            uri={imageUri(product.imageUrl, 'small')}
                            style={styles.universeImage}
                          />
                        </View>
                      ))}
                    </View>
                  </Pressable>
                ))}
            </View>
          </View>
        ) : null}
        {/* The import products with « Importer un produit » under them (owner, 2026-12-23). */}
        {browsing && (imports.data?.items.length ?? 0) > 0 ? (
          <View style={styles.block}>
            <Heading
              title={say(locale, ['Importation', 'استيراد', 'Import'])}
              why={say(locale, [
                'Sur commande, délai affiché sur chaque produit',
                'حسب الطلب، المدة ظاهرة على كل منتج',
                'Made to order, the delay shows on each product',
              ])}
              more={say(locale, ['Tout voir', 'عرض الكل', 'See all'])}
              onMore={() => browse(() => setKind('import'))}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.rail}
            >
              {(imports.data?.items ?? []).map((item) => (
                <ProductCard key={item.id} product={item} compact quick />
              ))}
            </ScrollView>
            {importShopName ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push('/import-request')}
                style={styles.importBar}
              >
                <View style={styles.importIcon}>
                  <Ionicons name="airplane" size={22} color={colors.amber} />
                </View>
                <View style={styles.headingText}>
                  <Text style={styles.importTitle}>
                    {say(locale, ['Importer un produit', 'استيراد منتج', 'Import a product'])}
                  </Text>
                  <Text style={styles.importNote}>
                    {say(locale, [
                      'Un lien ou une description suffit',
                      'رابط أو وصف يكفي',
                      'A link or a few words is enough',
                    ])}
                  </Text>
                </View>
                <Ionicons
                  name={locale === 'ar' ? 'chevron-back' : 'chevron-forward'}
                  size={20}
                  color="#fff"
                />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {/* The shops' paid promotions (owner, 2026-12-23), marked « Sponsorisé ». */}
        {browsing ? <SponsoredRow items={otherAds} /> : null}
        {browsing
          ? nearRows
              .filter((row) => row.items.length > 0)
              .map((row) => (
                <View key={row.key}>
                  <Text style={styles.section} accessibilityRole="header">
                    {row.title}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.recent}
                  >
                    {row.items.map((item) => (
                      <ProductCard key={item.id} product={item} compact quick />
                    ))}
                  </ScrollView>
                </View>
              ))
          : null}
        {browsing && recent.products.length > 0 ? (
          <View style={styles.block}>
            <Heading title={t.home.recent} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.rail}
            >
              {recent.products
                .filter((item) => item.offers.length > 0)
                .map((item) => (
                  <ProductCard key={item.id} product={item} compact quick />
                ))}
            </ScrollView>
          </View>
        ) : null}
        <Text style={styles.section} accessibilityRole="header">
          {category
            ? (categories.find(([slug]) => slug === category)?.[1] ?? t.home.catalog)
            : kind === 'import'
              ? say(locale, ['Importation', 'استيراد', 'Import'])
              : kind === 'small'
                ? say(locale, ['Petits prix', 'أسعار صغيرة', 'Small prices'])
                : say(locale, ['À découvrir', 'اكتشف', 'Discover'])}
          {shown.data ? (
            <Text style={styles.sectionCount}> · {shown.data.total ?? products.length}</Text>
          ) : null}
        </Text>
        <View style={styles.kinds} accessibilityRole="tablist">
          {(
            [
              ['all', say(locale, ['Tout', 'الكل', 'All'])],
              ['ready', say(locale, ['En stock', 'متوفر', 'In stock'])],
              ['small', say(locale, ['Moins de 2 000 DA', 'أقل من 2.000 د.ج', 'Under 2,000 DA'])],
              ['import', say(locale, ['✈️ Import', '✈️ استيراد', '✈️ Import'])],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected: kind === value }}
              onPress={() => setKind(value)}
              style={[styles.kind, kind === value && styles.kindOn]}
            >
              <Text style={[styles.kindText, kind === value && styles.kindTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {kind === 'import' && importShopName ? <ImportHero shopName={importShopName} /> : null}
        {shown.data?.similar ? (
          <Text style={text.muted}>
            {say(locale, [
              'Aucun résultat exact. Produits aux noms proches.',
              'لا توجد نتائج مطابقة. منتجات بأسماء قريبة.',
              'No exact matches. Products with similar names.',
            ])}
          </Text>
        ) : null}
        <Segmented<SortMode>
          options={[
            ['relevance', t.home.sortRelevance],
            ['priceAsc', t.home.sortPriceAsc],
            ['priceDesc', t.home.sortPriceDesc],
          ]}
          value={sort}
          onChange={setSort}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.home.filters}${activeFilters ? ` · ${activeFilters}` : ''}`}
          accessibilityState={{ expanded: filtersOpen }}
          onPress={() => setFiltersOpen((open) => !open)}
          style={styles.filterToggle}
        >
          <Ionicons name="options-outline" size={18} color={colors.primary} />
          <Text style={styles.filterToggleText}>
            {t.home.filters}
            {activeFilters ? ` · ${activeFilters}` : ''}
          </Text>
        </Pressable>
        {filtersOpen ? (
          <View style={styles.filterPanel}>
            <Checkbox
              checked={filters.inStock}
              label={t.home.inStock}
              onToggle={() => setFilters((current) => ({ ...current, inStock: !current.inStock }))}
            />
            {/* Shop filters (owner, 2026-12-20), as on the website. */}
            {TOGGLES.map((toggle) => (
              <Checkbox
                key={toggle}
                checked={filters.toggles.includes(toggle)}
                label={say(locale, TOGGLE_WORDS[toggle])}
                onToggle={() =>
                  setFilters((current) => ({
                    ...current,
                    toggles: current.toggles.includes(toggle)
                      ? current.toggles.filter((item) => item !== toggle)
                      : [...current.toggles, toggle],
                  }))
                }
              />
            ))}
            {brandChoices.length > 0 ? (
              <>
                <Text style={styles.filterHeading}>
                  {say(locale, ['Marque', 'العلامة', 'Brand'])}
                </Text>
                {brandChoices.map((brand) => (
                  <Checkbox
                    key={brand.name}
                    checked={filters.brands.includes(brand.name)}
                    label={brand.count > 0 ? `${brand.name} (${brand.count})` : brand.name}
                    onToggle={() =>
                      setFilters((current) => ({
                        ...current,
                        brands: current.brands.includes(brand.name)
                          ? current.brands.filter((item) => item !== brand.name)
                          : [...current.brands, brand.name],
                      }))
                    }
                  />
                ))}
              </>
            ) : null}
            <CommuneFilter
              value={filters.commune ?? null}
              onChange={(commune) =>
                setFilters(({ commune: _previous, ...current }) =>
                  commune ? { ...current, commune } : current,
                )
              }
            />
            <View style={styles.priceRow}>
              <View style={styles.priceField}>
                <Field
                  label={t.home.priceMin}
                  value={priceDraft.min}
                  onChangeText={(min) => setPriceDraft((current) => ({ ...current, min }))}
                  keyboardType="number-pad"
                  maxLength={8}
                />
              </View>
              <View style={styles.priceField}>
                <Field
                  label={t.home.priceMax}
                  value={priceDraft.max}
                  onChangeText={(max) => setPriceDraft((current) => ({ ...current, max }))}
                  keyboardType="number-pad"
                  maxLength={8}
                />
              </View>
            </View>
            <Button
              label={t.home.applyFilters}
              variant="secondary"
              onPress={() =>
                setFilters((current) => ({
                  ...current,
                  min: parsePriceBound(priceDraft.min),
                  max: parsePriceBound(priceDraft.max),
                }))
              }
            />
            {shown.data ? (
              <Button
                label={say(locale, [
                  `Voir ${shown.data.total ?? products.length} produits`,
                  `عرض ${shown.data.total ?? products.length} منتج`,
                  `See ${shown.data.total ?? products.length} products`,
                ])}
                onPress={() => setFiltersOpen(false)}
              />
            ) : null}
            {activeFilters ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setPriceDraft({ min: '', max: '' });
                  setFilters({ inStock: false, brands: [], toggles: [] });
                }}
              >
                <Text style={styles.clearFilters}>{t.home.clearFilters}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <LoadState
          loading={shown.loading && !shown.data}
          error={shown.data ? undefined : shown.error}
          onRetry={() => void shown.reload()}
        />
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      {/* Navy strip under the clock: the status bar stays readable while the page scrolls. */}
      <View style={{ height: insets.top, backgroundColor: colors.navy }} />
      <View style={styles.clip}>
        <Animated.FlatList
          ref={list}
          style={styles.list}
          contentContainerStyle={[styles.content, { paddingBottom: 40 + 66 + insets.bottom }]}
          onScroll={onScroll}
          scrollEventThrottle={16}
          columnWrapperStyle={styles.row}
          data={products}
          keyExtractor={(product) => product.id}
          numColumns={2}
          ListHeaderComponent={header}
          ListEmptyComponent={
            shown.data ? (
              <View style={styles.pad}>
                <Empty fennou="search" text={t.home.empty} />
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <ProductCard product={item} quick />}
          onEndReached={() => void shown.loadMore()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            <>
              {shown.hasMore ? (
                <View style={styles.pad}>
                  <Button
                    label={t.home.more}
                    variant="secondary"
                    busy={shown.loadingMore}
                    onPress={() => void shown.loadMore()}
                  />
                </View>
              ) : null}
              {/* Under every search, an empty one included. */}
              {importShopName && query ? (
                <View style={styles.pad}>
                  <ImportCard shopName={importShopName} query={query} />
                </View>
              ) : null}
            </>
          }
          refreshControl={
            <RefreshControl
              {...HIDDEN_SPINNER}
              refreshing={shown.loading && !!shown.data}
              progressViewOffset={8 + brandH + 12 + searchH + 14}
              onRefresh={() => {
                void shown.reload();
                void recent.reload();
              }}
            />
          }
        />
        <FennouRefreshing
          visible={shown.loading && !!shown.data}
          top={8 + brandH + 12 + searchH + 14}
        />
        {pinned}
      </View>
      <CartReminderPopup />
    </View>
  );
}

const UNIVERSE_TINTS = ['#fbdfe8', '#ffe7bd', '#d9efe7', '#dfe6fb'] as const;

function Heading({
  title,
  why,
  more,
  onMore,
}: {
  readonly title: string;
  readonly why?: string;
  readonly more?: string;
  readonly onMore?: () => void;
}) {
  return (
    <View style={styles.heading}>
      <View style={styles.headingText}>
        <Text style={styles.headingTitle} accessibilityRole="header">
          {title}
        </Text>
        {why ? <Text style={styles.why}>{why}</Text> : null}
      </View>
      {more ? (
        <Pressable accessibilityRole="button" onPress={onMore} style={styles.headingMore}>
          <Text style={styles.headingMoreText}>{more}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  topActions: { flexDirection: 'row', alignItems: 'center' },
  place: {
    maxWidth: '100%',
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  placeText: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: '#e6ebf7' },
  categories: { paddingTop: 14 },
  block: { gap: 12, marginTop: 6 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headingText: { flex: 1, gap: 2 },
  headingTitle: { fontSize: 21, fontWeight: '800', color: colors.ink },
  headingMore: { minHeight: 44, justifyContent: 'center' },
  headingMoreText: { fontSize: 14, fontWeight: '700', color: colors.primaryDark },
  why: { fontSize: 13, color: colors.muted },
  bleed: { marginHorizontal: -gap },
  rail: { gap: 10, paddingHorizontal: gap, paddingBottom: 2 },
  importBar: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: colors.navy,
  },
  importIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navySub,
  },
  importTitle: { fontSize: 16, fontWeight: '800', color: '#fff' },
  importNote: { fontSize: 13, fontWeight: '600', color: '#c7d0e6' },
  smallGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 10 },
  smallPart: { flexGrow: 1, flexBasis: '30%', maxWidth: '32%', gap: 4 },
  smallImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: colors.card,
  },
  smallPrice: { fontSize: 16, fontWeight: '800', color: colors.ink },
  smallName: { fontSize: 12, color: colors.muted },
  universes: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  universe: {
    flexGrow: 1,
    flexBasis: '46%',
    maxWidth: '50%',
    gap: 10,
    padding: 10,
    borderRadius: 20,
  },
  universeHead: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    paddingHorizontal: 4,
  },
  universeName: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: colors.amberInk,
  },
  universeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  // The part takes the width and the photo follows it: growing on the photo itself left it
  // empty on phones (fine on the web).
  universePart: { flexGrow: 1, flexBasis: '45%' },
  universeImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  kinds: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  kind: {
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  kindOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  kindText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  kindTextOn: { color: colors.card },
  filterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    alignSelf: 'flex-start',
  },
  filterToggleText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  filterPanel: {
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  priceRow: { flexDirection: 'row', gap: 10 },
  priceField: { flex: 1 },
  filterHeading: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 4 },
  clearFilters: { color: colors.primary, textDecorationLine: 'underline', paddingVertical: 6 },
  screen: { flex: 1, backgroundColor: colors.page },
  list: { flex: 1, backgroundColor: colors.page },
  clip: { flex: 1, overflow: 'hidden' },
  pinned: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2 },
  content: { gap: 14, paddingBottom: 40 },
  row: { gap: 12, paddingHorizontal: gap },
  pad: { paddingHorizontal: gap },
  header: { gap: 0 },
  body: { gap: 14, padding: gap, paddingBottom: 0 },
  navy: {
    backgroundColor: colors.navy,
    paddingHorizontal: gap,
    paddingBottom: 14,
    gap: 12,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandText: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  mark: { width: 34, height: 30, resizeMode: 'contain' },
  wordmark: {
    fontSize: 19,
    lineHeight: 23,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.6,
  },
  section: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 4 },
  sectionCount: { color: colors.muted, fontWeight: '700' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, minHeight: 50, paddingHorizontal: 18 },
  searchClear: { paddingHorizontal: 8 },
  searchGo: {
    width: 42,
    height: 42,
    margin: 4,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amber,
  },
  recent: { gap: 12, paddingVertical: 2 },
});
