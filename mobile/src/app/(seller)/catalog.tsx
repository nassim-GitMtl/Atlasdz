import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { Photo } from '@/components/photo';
import {
  Badge,
  Button,
  Card,
  Empty,
  LoadState,
  Screen,
  ScreenHeader,
  SearchBar,
  Segmented,
  text,
} from '@/components/ui';
import { imageUri } from '@/lib/config';
import { fill, formatMoney, localized } from '@/lib/format';
import { withVariant } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { missingDetails } from '@/lib/product-check';
import type { CatalogEntry, ProductSubmission, SellerOffer } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { PromoSheet } from '@/components/promo-sheet';
import { discountPercent, endsInLabel } from '@/lib/promotion';

type CatalogView = 'products' | 'offers';

export default function SellerCatalogScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const [view, setView] = useState<CatalogView>('products');
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  // « Mettre en promo » (approved canvas HRvYYzU9, AppCatalog): tick offers, then one sheet.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [sheet, setSheet] = useState(false);
  const submissions = useRequest('catalog-submissions', () =>
    session.request<{ items: ProductSubmission[] }>('/api/v1/seller/products'),
  );
  const offers = useRequest('catalog-offers', () =>
    session.request<{ items: SellerOffer[] }>('/api/v1/seller/offers'),
  );
  // Approved catalogue products: any seller may sell them (one shared product page).
  const catalog = useRequest('catalog-entries', () =>
    session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
  );
  const reloadSubmissions = submissions.reload;
  const reloadOffers = offers.reload;
  const reloadCatalog = catalog.reload;
  const reload = useCallback(() => {
    void reloadSubmissions();
    void reloadOffers();
    void reloadCatalog();
  }, [reloadSubmissions, reloadOffers, reloadCatalog]);
  useFocusEffect(reload);

  const entry = (productId: string) => catalog.data?.items.find((item) => item.id === productId);
  const current = view === 'products' ? submissions : offers;
  // Search by name, in the lists already loaded (redesign 2026-12-22).
  const needle = query.trim().toLocaleLowerCase();
  const matches = (title: string) => !needle || title.toLocaleLowerCase().includes(needle);
  const productItems = (submissions.data?.items ?? []).filter((item) =>
    matches(localized(item.title, locale)),
  );
  const offerItems = (offers.data?.items ?? []).filter((offer) => {
    const product = entry(offer.productId);
    return matches(product ? localized(product.title, locale) : '');
  });
  // Price range and stock of a product, from the shop's own offers on it.
  const offerSummary = (productId: string | null | undefined) => {
    const own = productId
      ? (offers.data?.items ?? []).filter((offer) => offer.productId === productId)
      : [];
    if (own.length === 0) return null;
    const prices = own.map((offer) => offer.priceMinor);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    return {
      price:
        low === high
          ? formatMoney(low, locale)
          : `${formatMoney(low, locale)} – ${formatMoney(high, locale)}`,
      stock: own.reduce((sum, offer) => sum + offer.availableQuantity, 0),
    };
  };

  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  // Stock pill from the real quantity only: none left, or how many.
  const stockBadge = (stock: number) =>
    stock > 0 ? (
      <Badge label={`${say('En stock', 'متوفر', 'In stock')} : ${stock}`} tone="good" />
    ) : (
      <Badge label={say('Rupture de stock', 'نفد المخزون', 'Out of stock')} tone="bad" />
    );
  return (
    <Screen refreshing={current.loading && !!current.data} onRefresh={reload}>
      <ScreenHeader
        subtitle={say(
          'Vos produits et vos prix. Touchez une ligne pour la modifier.',
          'منتجاتك وأسعارك. المس سطرًا لتعديله.',
          'Your products and prices. Tap a line to change it.',
        )}
      >
        {view === 'products' ? (
          <Button
            variant="strong"
            label={t.catalog.newProduct}
            onPress={() => router.push('/seller/product/new')}
          />
        ) : (
          <Button
            label={t.catalog.newOffer}
            variant="strong"
            onPress={() => setChoosing(!choosing)}
          />
        )}
      </ScreenHeader>
      <SearchBar
        label={say('Rechercher un produit', 'ابحث عن منتج', 'Search a product')}
        value={query}
        onChangeText={setQuery}
      />
      <Segmented<CatalogView>
        options={[
          ['products', t.catalog.products],
          ['offers', t.catalog.offers],
        ]}
        value={view}
        onChange={setView}
      />
      <LoadState
        loading={current.loading && !current.data}
        error={current.data ? undefined : current.error}
        onRetry={reload}
      />
      {view === 'products' ? (
        <>
          {submissions.data && submissions.data.items.length === 0 ? (
            <Empty
              icon="cube-outline"
              text={t.catalog.productsEmpty}
              action={{
                label: t.catalog.newProduct,
                onPress: () => router.push('/seller/product/new'),
              }}
            />
          ) : null}
          {submissions.data && submissions.data.items.length > 0 && productItems.length === 0 ? (
            <Empty icon="search-outline" text={t.seller.noMatch} />
          ) : null}
          {productItems.map((submission) => {
            const image = submission.productId ? entry(submission.productId)?.imageUrl : undefined;
            const summary = offerSummary(submission.productId);
            return (
              <Pressable
                key={submission.id}
                accessibilityRole="link"
                onPress={() => router.push(`/seller/product/${submission.id}`)}
                style={({ pressed }) => pressed && { opacity: 0.85 }}
              >
                <Card>
                  <View style={styles.row}>
                    {image ? (
                      <Photo uri={imageUri(image, 'small')} style={styles.thumb} />
                    ) : (
                      <View style={[styles.thumb, styles.noPhoto]}>
                        <Ionicons name="image-outline" size={26} color={colors.muted} />
                      </View>
                    )}
                    <View style={styles.grow}>
                      <Text style={text.heading} numberOfLines={2}>
                        {localized(submission.title, locale)}
                      </Text>
                      <Text style={text.muted}>{localized(submission.category.title, locale)}</Text>
                      {summary ? <Text style={styles.price}>{summary.price}</Text> : null}
                      <View style={styles.pills}>
                        {summary ? stockBadge(summary.stock) : null}
                        <Badge
                          label={t.catalog[submission.status]}
                          tone={
                            submission.status === 'APPROVED'
                              ? 'good'
                              : submission.status === 'REJECTED'
                                ? 'bad'
                                : 'wait'
                          }
                        />
                        {submission.status === 'APPROVED' &&
                        submission.canRevise &&
                        missingDetails(submission).length > 0 ? (
                          <Badge
                            label={
                              locale === 'ar'
                                ? 'يحتاج إكمالًا'
                                : locale === 'en'
                                  ? 'To complete'
                                  : 'À compléter'
                            }
                            tone="wait"
                          />
                        ) : null}
                      </View>
                    </View>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </>
      ) : (
        <>
          {choosing ? (
            <Card>
              <Text style={text.heading}>{t.catalog.chooseProduct}</Text>
              {catalog.data?.items.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setChoosing(false);
                    router.push(`/seller/offer/new?productId=${item.id}`);
                  }}
                  style={({ pressed }) => [
                    styles.choice,
                    pressed && { backgroundColor: colors.soft },
                  ]}
                >
                  <Photo uri={imageUri(item.imageUrl, 'small')} style={styles.thumbSmall} />
                  <Text style={[text.body, styles.grow]} numberOfLines={2}>
                    {localized(item.title, locale)}
                  </Text>
                </Pressable>
              ))}
            </Card>
          ) : null}
          {offers.data && offers.data.items.length === 0 ? (
            <Empty icon="pricetags-outline" text={t.catalog.offersEmpty} />
          ) : null}
          {offers.data && offers.data.items.length > 0 && !selecting ? (
            <View style={styles.pair}>
              <View style={styles.grow}>
                <Button
                  label={t.catalog.quickUpdate}
                  variant="secondary"
                  onPress={() => router.push('/seller/quick')}
                />
              </View>
              <View style={styles.grow}>
                <Button
                  label={say('Mettre en promo', 'وضع تخفيض', 'Put on sale')}
                  variant="danger"
                  onPress={() => setSelecting(true)}
                />
              </View>
            </View>
          ) : null}
          {selecting ? (
            <View style={styles.pickBar}>
              <Text style={[text.body, styles.grow]}>
                {say(
                  'Cochez les produits à mettre en promo.',
                  'حدّد المنتجات التي تريد تخفيضها.',
                  'Tick the products to put on sale.',
                )}
              </Text>
              <Button
                label={say('Annuler', 'إلغاء', 'Cancel')}
                variant="secondary"
                onPress={() => {
                  setSelecting(false);
                  setPicked(new Set());
                }}
              />
              <Button
                label={`${say('Mettre en promo', 'وضع تخفيض', 'Put on sale')} (${picked.size})`}
                variant="danger"
                disabled={picked.size === 0}
                onPress={() => setSheet(true)}
              />
            </View>
          ) : null}
          {offers.data && offers.data.items.length > 0 && offerItems.length === 0 ? (
            <Empty icon="search-outline" text={t.seller.noMatch} />
          ) : null}
          {offerItems.map((offer) => {
            const product = entry(offer.productId);
            const ticked = picked.has(offer.id);
            const endsIn = offer.promotion ? endsInLabel(offer.promotion.endsAt, locale) : null;
            return (
              <Pressable
                key={offer.id}
                accessibilityRole={selecting ? 'checkbox' : 'link'}
                accessibilityState={selecting ? { checked: ticked } : undefined}
                onPress={() =>
                  selecting
                    ? setPicked((set) => {
                        const next = new Set(set);
                        if (next.has(offer.id)) next.delete(offer.id);
                        else next.add(offer.id);
                        return next;
                      })
                    : router.push(`/seller/offer/${offer.id}`)
                }
                style={({ pressed }) => pressed && { opacity: 0.85 }}
              >
                <Card>
                  <View style={styles.row}>
                    {selecting ? (
                      <Ionicons
                        name={ticked ? 'checkbox' : 'square-outline'}
                        size={26}
                        color={ticked ? colors.navy : colors.muted}
                        style={styles.tick}
                      />
                    ) : null}
                    {product ? (
                      <Photo uri={imageUri(product.imageUrl, 'small')} style={styles.thumb} />
                    ) : null}
                    <View style={styles.grow}>
                      <Text style={text.heading} numberOfLines={2}>
                        {product
                          ? withVariant(localized(product.title, locale), offer.variantLabel)
                          : '—'}
                      </Text>
                      <Text style={text.price}>{formatMoney(offer.priceMinor, locale)}</Text>
                      {offer.promotion && endsIn ? (
                        <Text style={styles.onSale}>
                          {say(
                            'En promo −{p} % · fin dans {t}',
                            'تخفيض −{p} % · ينتهي بعد {t}',
                            'On sale −{p} % · ends in {t}',
                          )
                            .replace(
                              '{p}',
                              String(discountPercent(offer.promotion.priceMinor, offer.priceMinor)),
                            )
                            .replace('{t}', endsIn)}
                        </Text>
                      ) : null}
                      {stockBadge(offer.availableQuantity)}
                      {offer.waitingCustomers ? (
                        <Text style={styles.waiting}>
                          {fill(t.catalog.waiting, { n: offer.waitingCustomers })}
                        </Text>
                      ) : null}
                      <Badge
                        label={
                          offer.status === 'APPROVED' ? t.catalog.online : t.catalog[offer.status]
                        }
                        tone={
                          offer.status === 'APPROVED'
                            ? 'good'
                            : offer.status === 'PENDING_REVIEW'
                              ? 'wait'
                              : 'bad'
                        }
                      />
                    </View>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </>
      )}
      {sheet ? (
        <PromoSheet
          offers={(offers.data?.items ?? []).filter((offer) => picked.has(offer.id))}
          names={(offer) => {
            const product = entry(offer.productId);
            return product
              ? withVariant(localized(product.title, locale), offer.variantLabel)
              : '—';
          }}
          onClose={() => {
            setSheet(false);
            setSelecting(false);
            setPicked(new Set());
          }}
          onDone={() => void offers.reload()}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 10 },
  pickBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fdecef',
  },
  tick: { alignSelf: 'center' },
  onSale: { color: '#b00d33', fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12 },
  waiting: { color: colors.warning, fontWeight: '700' },
  grow: { flex: 1, gap: 4 },
  price: { fontSize: 16, fontWeight: '800', color: colors.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: colors.soft },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  thumbSmall: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.soft },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 4,
  },
});
