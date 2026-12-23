import { FennouRefreshing, FennouSeason, HIDDEN_SPINNER } from '@/components/fennou';
import { CategoryBar } from '@/components/category-bar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Animated,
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
import { ProductCard, SummaryCard } from '@/components/product-card';
import { Button, Checkbox, Empty, Field, LoadState, Segmented, text } from '@/components/ui';
import {
  FAST_HANDLING_DAYS,
  filterParams,
  parsePriceBound,
  TOGGLES,
  type Toggle,
} from '@/lib/price-filter';
import { CommuneFilter } from '@/components/commune-filter';
import { CommuneSheet, usePlaces } from '@/components/commune-sheet';
import { HeaderActions } from '@/components/space-pill';
import type { Place } from '@/components/place-picker';
import { SearchSuggestions } from '@/components/search-suggestions';
import { api } from '@/lib/api';
import { byEndingSoon } from '@/lib/promotion';
import type { SortMode } from '@/lib/collections';
import { imageUri } from '@/lib/config';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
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
  // Visible kind filter (owner, 2026-12-21): all, in stock only, or imports only.
  const [kind, setKind] = useState<'all' | 'ready' | 'import'>('all');
  const browsing = !query && !category && kind === 'all';
  const importShop = useRequest(kind === 'import' ? 'import-shop' : null, () =>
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
  // Promotions (owner, 2026-12-23, canvas QMz1gBAU1oMFZ5rHyQ6cPY): every running price
  // promotion, the soonest end first, right under the commune line.
  const flash = useRequest('promotions', () =>
    api<CatalogProductList>('/api/v1/catalog/products?promo=true&limit=12'),
  );
  const deals = byEndingSoon(flash.data?.items ?? []);
  const discover = locale === 'ar' ? 'اكتشف' : locale === 'en' ? 'Discover' : 'Découvrir';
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
  const home = library.delivery?.destinationId ?? null;
  const places = usePlaces();
  const homeName = (() => {
    const place = places.items.find((d) => d.id === home);
    // The register writes French names in capitals: « SOUR » reads « Sour ».
    const pretty = (name: string) =>
      name === name.toUpperCase()
        ? name
            .toLowerCase()
            .replace(
              /(^|[\s'’-])(\p{L})/gu,
              (_, sep: string, letter: string) => sep + letter.toUpperCase(),
            )
        : name;
    return place
      ? `${pretty(localized(place.name, locale))}${place.wilaya ? `, ${pretty(localized(place.wilaya.name, locale))}` : ''}`
      : null;
  })();
  const nearFree = useRequest(home ? `near-free-${home}` : null, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?deliversTo=${home}&near=FREE_SHIPPING&limit=8`,
    ),
  );
  const nearShops = useRequest(home ? `near-shops-${home}` : null, () =>
    api<CatalogProductList>(`/api/v1/catalog/products?deliversTo=${home}&near=LOCAL_SHOPS&limit=8`),
  );
  const nearRows = [
    {
      key: 'free',
      title: say(locale, [
        'Livraison gratuite chez vous',
        'توصيل مجاني إليك',
        'Free delivery to you',
      ]),
      items: nearFree.data?.items ?? [],
    },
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
          <View
            style={styles.brand}
            accessible
            accessibilityRole="header"
            accessibilityLabel="atlas dz"
          >
            <Image source={require('../../../assets/mark.png')} style={styles.mark} />
            <Text style={styles.wordmark}>atlas dz</Text>
          </View>
          {/* The bell replaces the language switch, now in Account (owner, 2026-12-18). */}
          <HeaderActions bell={<NotificationBell />} />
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
      <View style={{ height: 8 + brandH + 12 + searchH + 12, backgroundColor: colors.navy }} />
      {categories.length > 0 ? (
        // Categories bar (approved 2026-12-10), on the navy sub-bar like the website.
        <View style={styles.navySub}>
          <CategoryBar
            categories={categoryItems}
            current={category}
            onChange={setCategory}
            locale={locale}
            dark
          />
        </View>
      ) : null}
      <View style={styles.body}>
        <View style={styles.kinds} accessibilityRole="tablist">
          {(
            [
              ['all', say(locale, ['Tout', 'الكل', 'All'])],
              ['ready', say(locale, ['En stock', 'متوفر', 'In stock'])],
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
        <CommuneSheet forced={picking} onClose={() => setPicking(false)} />
        <FennouSeason locale={locale} />
        {browsing ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setPicking(true)}
            style={styles.deliverTo}
          >
            <Ionicons name="location" size={18} color={colors.primary} />
            <Text style={styles.deliverToText} numberOfLines={1}>
              {homeName
                ? `${say(locale, ['Livrer à', 'التوصيل إلى', 'Deliver to'])} ${homeName}`
                : say(locale, ['Choisir ma commune', 'اختر بلديتي', 'Choose my commune'])}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
        {browsing && deals.length > 0 ? (
          <View style={styles.deals}>
            <View style={styles.dealsHead}>
              <Text style={styles.dealsTitle} accessibilityRole="header">
                {say(locale, ['Promotions', 'العروض', 'Deals'])}
              </Text>
              <Pressable accessibilityRole="link" onPress={() => router.push('/flash')}>
                <Text style={styles.flashMore}>
                  {say(locale, ['Tout voir', 'عرض الكل', 'See all'])}
                </Text>
              </Pressable>
            </View>
            <Text style={styles.dealsCount}>
              {(() => {
                const n = flash.data?.total ?? deals.length;
                return say(locale, [
                  `${n} produit${n > 1 ? 's' : ''} à prix réduit en ce moment`,
                  `${n} منتج بسعر مخفّض حاليًا`,
                  `${n} product${n > 1 ? 's' : ''} on sale right now`,
                ]);
              })()}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recent}
            >
              {deals.map((item) => (
                <ProductCard key={item.id} product={item} compact />
              ))}
            </ScrollView>
          </View>
        ) : null}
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
                      <ProductCard key={item.id} product={item} compact />
                    ))}
                  </ScrollView>
                </View>
              ))
          : null}
        {browsing
          ? (tiles.data ?? []).map(({ category: item, products: items }) => (
              <View key={item.slug} style={styles.tile}>
                <Text style={styles.tileTitle} accessibilityRole="header">
                  {localized(item.title, locale)}
                </Text>
                <View style={styles.tileGrid}>
                  {items.slice(0, 4).map((product) => (
                    <Pressable
                      key={product.id}
                      accessibilityRole="link"
                      accessibilityLabel={localized(product.title, locale)}
                      onPress={() => router.push(`/product/${product.slug}`)}
                      style={styles.tilePart}
                    >
                      <Photo uri={imageUri(product.imageUrl, 'small')} style={styles.tileImage} />
                      <Text style={styles.tileName} numberOfLines={1}>
                        {localized(product.title, locale)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setCategory(item.slug)}
                  style={styles.tileMore}
                >
                  <Text style={styles.tileMoreText}>
                    {discover} {localized(item.title, locale)}
                  </Text>
                </Pressable>
              </View>
            ))
          : null}
        {browsing && recent.items && recent.items.length > 0 ? (
          <>
            <Text style={styles.section}>{t.home.recent}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recent}
            >
              {recent.items.map((item) => (
                <SummaryCard key={item.slug} item={item} compact />
              ))}
            </ScrollView>
          </>
        ) : null}
        <Text style={styles.section} accessibilityRole="header">
          {category
            ? (categories.find(([slug]) => slug === category)?.[1] ?? t.home.catalog)
            : kind === 'import'
              ? say(locale, ['Import sur commande', 'استيراد حسب الطلب', 'Import to order'])
              : t.home.catalog}
          {shown.data ? (
            <Text style={styles.sectionCount}> · {shown.data.total ?? products.length}</Text>
          ) : null}
        </Text>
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
          renderItem={({ item }) => <ProductCard product={item} />}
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
              {kind === 'import' && importShop.data?.shop ? (
                // « Produit introuvable ? » (owner, 2026-12-21): ask the import shop.
                <View style={[styles.pad, styles.importCard]}>
                  <Text style={styles.importTitle}>
                    {say(locale, [
                      '📦 Produit introuvable ?',
                      '📦 لم تجد المنتج؟',
                      '📦 Can’t find a product?',
                    ])}
                  </Text>
                  <Text style={styles.importText}>
                    {say(locale, [
                      'Demandez-nous de l’importer : prix et délai dans vos Messages.',
                      'اطلب منا استيراده: السعر والمدة في رسائلك.',
                      'Ask us to import it: price and delay in your Messages.',
                    ])}
                  </Text>
                  <Button
                    label={say(locale, [
                      'Demander une importation',
                      'اطلب استيراد منتج',
                      'Request an import',
                    ])}
                    onPress={() => router.push('/import-request')}
                  />
                </View>
              ) : null}
            </>
          }
          refreshControl={
            <RefreshControl
              {...HIDDEN_SPINNER}
              refreshing={shown.loading && !!shown.data}
              progressViewOffset={8 + brandH + 12 + searchH + 12}
              onRefresh={() => {
                void shown.reload();
                void recent.reload();
              }}
            />
          }
        />
        <FennouRefreshing
          visible={shown.loading && !!shown.data}
          top={8 + brandH + 12 + searchH + 12}
        />
        {pinned}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  importCard: {
    gap: 8,
    margin: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  importTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  importText: { color: colors.muted, fontSize: 14 },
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
  navy: { backgroundColor: colors.navy, paddingHorizontal: gap, paddingBottom: 12, gap: 12 },
  navySub: { backgroundColor: colors.navySub, paddingHorizontal: gap, paddingVertical: 10 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mark: { width: 34, height: 30, resizeMode: 'contain' },
  wordmark: { fontSize: 24, fontWeight: '800', color: '#fff', letterSpacing: -1 },
  section: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 4 },
  flashHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deals: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#f0d3da',
    borderRadius: 14,
    backgroundColor: '#fff1f4',
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 4,
  },
  dealsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dealsTitle: { fontSize: 20, fontWeight: '800', color: '#b00d33' },
  dealsCount: { fontSize: 13, color: '#4a5270', marginBottom: 6 },
  deliverTo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  deliverToText: { flex: 1, color: colors.ink, fontWeight: '700' },
  flashMore: { fontSize: 14, fontWeight: '800', color: colors.primary },
  sectionCount: { color: colors.muted, fontWeight: '700' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, minHeight: 50, paddingHorizontal: 14 },
  searchClear: { paddingHorizontal: 8 },
  searchGo: {
    width: 56,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amber,
  },
  tile: { backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 12 },
  tileTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tilePart: { width: '47.5%', gap: 6 },
  tileImage: { width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: colors.surface },
  tileName: { fontSize: 14, color: colors.ink },
  tileMore: { minHeight: 44, justifyContent: 'center' },
  tileMoreText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  recent: { gap: 12, paddingVertical: 2 },
});
