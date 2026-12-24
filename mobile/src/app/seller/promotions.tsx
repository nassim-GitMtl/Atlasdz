import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { PromoSheet } from '@/components/promo-sheet';
import { Text } from '@/components/text';
import {
  Button,
  Empty,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
  Section,
  text,
} from '@/components/ui';
import { withVariant } from '@/lib/collections';
import { imageUri } from '@/lib/config';
import { formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { discountPercent } from '@/lib/promotion';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { CatalogEntry, SellerOffer } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

const running = (offer: SellerOffer) =>
  offer.promotion && Date.parse(offer.promotion.endsAt) > Date.now() ? offer.promotion : null;

/** « Promotions » (owner, 2026-12-24): what is on sale, and a sale on several products at once. */
export default function PromotionsScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const offers = useRequest('catalog-offers', () =>
    session.request<{ items: SellerOffer[] }>('/api/v1/seller/offers'),
  );
  const catalog = useRequest('catalog-entries', () =>
    session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
  );
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<{ done: number; failed: number } | null>(null);
  const { reload } = offers;
  const { reload: reloadCatalog } = catalog;
  const refresh = useCallback(() => {
    void reload();
    void reloadCatalog();
  }, [reload, reloadCatalog]);
  useFocusEffect(refresh);

  const live = (offers.data?.items ?? []).filter((offer) => offer.status === 'APPROVED');
  const onSale = live.filter((offer) => running(offer));
  const others = live.filter((offer) => !running(offer));
  const chosen = live.filter((offer) => picked.has(offer.id));
  const chosenOnSale = chosen.filter((offer) => running(offer));
  const product = (offer: SellerOffer) =>
    catalog.data?.items.find((item) => item.id === offer.productId);
  const name = (offer: SellerOffer) => {
    const found = product(offer);
    return found ? withVariant(localized(found.title, locale), offer.variantLabel) : '—';
  };

  async function stop() {
    setBusy(true);
    setStopped(null);
    let done = 0;
    for (const offer of chosenOnSale) {
      try {
        const current = await session.request<SellerOffer>(`/api/v1/seller/offers/${offer.id}`);
        await session.request<SellerOffer>(`/api/v1/seller/offers/${offer.id}`, {
          body: {
            priceMinor: current.priceMinor,
            availableQuantity: current.availableQuantity,
            handlingDays: current.handlingDays,
            preorder: current.preorder ?? null,
            promotion: null,
            expectedVersion: current.rowVersion,
          },
        });
        done += 1;
      } catch {
        // Counted below as not stopped.
      }
    }
    setStopped({ done, failed: chosenOnSale.length - done });
    setPicked(new Set());
    setBusy(false);
    refresh();
  }

  const row = (offer: SellerOffer) => {
    const on = picked.has(offer.id);
    const promotion = running(offer);
    const packsOnly = offer.sellsUnit === false && !promotion;
    const photo = product(offer)?.imageUrl;
    return (
      <Pressable
        key={offer.id}
        accessibilityRole="checkbox"
        accessibilityLabel={name(offer)}
        aria-checked={on}
        accessibilityState={{ checked: on, disabled: packsOnly }}
        disabled={packsOnly || busy}
        onPress={() => {
          setStopped(null);
          setPicked((set) => {
            const next = new Set(set);
            if (!next.delete(offer.id)) next.add(offer.id);
            return next;
          });
        }}
        style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && { opacity: 0.85 }]}
      >
        <Ionicons
          name={on ? 'checkbox' : 'square-outline'}
          size={26}
          color={on ? colors.primary : packsOnly ? colors.line : colors.muted}
        />
        {photo ? (
          <Photo uri={imageUri(photo, 'small')} style={styles.photo} />
        ) : (
          <View style={styles.photo} />
        )}
        <View style={styles.grow}>
          <Text style={styles.name} numberOfLines={2}>
            {name(offer)}
          </Text>
          <View style={styles.prices}>
            <Text style={promotion ? styles.sale : styles.price}>
              {formatMoney(promotion?.priceMinor ?? offer.priceMinor, locale)}
            </Text>
            {promotion ? (
              <Text style={styles.was}>{formatMoney(offer.priceMinor, locale)}</Text>
            ) : null}
          </View>
          {promotion ? (
            <Text style={styles.until}>
              {`−${discountPercent(promotion.priceMinor, offer.priceMinor)} % · `}
              {say(locale, ['jusqu’au', 'حتى', 'until'])} {formatDate(promotion.endsAt, locale)}
            </Text>
          ) : packsOnly ? (
            <Text style={text.muted}>
              {say(locale, ['Vendu en lots seulement', 'يُباع بالحزم فقط', 'Packs only'])}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <>
      <Screen
        refreshing={offers.loading && !!offers.data}
        onRefresh={refresh}
        footer={
          live.length > 0 ? (
            <SaveBar>
              <Button
                label={
                  chosen.length === 0
                    ? say(locale, ['Cochez des produits', 'حدّد منتجات', 'Tick some products'])
                    : say(locale, [
                        `Mettre en promo (${chosen.length})`,
                        `وضع تخفيض (${chosen.length})`,
                        `Put on sale (${chosen.length})`,
                      ])
                }
                variant="danger"
                disabled={chosen.length === 0 || busy}
                onPress={() => setSheet(true)}
              />
              {chosenOnSale.length > 0 ? (
                <Button
                  label={say(locale, [
                    `Arrêter la promo (${chosenOnSale.length})`,
                    `إيقاف التخفيض (${chosenOnSale.length})`,
                    `Stop the sale (${chosenOnSale.length})`,
                  ])}
                  variant="secondary"
                  busy={busy}
                  onPress={() => void stop()}
                />
              ) : null}
            </SaveBar>
          ) : undefined
        }
      >
        <ScreenHeader
          subtitle={say(locale, [
            'Cochez vos produits, choisissez la remise et la date de fin. Ensuite le prix normal revient tout seul.',
            'حدّد منتجاتك، واختر التخفيض وتاريخ النهاية. بعدها يعود السعر العادي وحده.',
            'Tick your products, choose the discount and the last day. The usual price then comes back by itself.',
          ])}
        />
        <LoadState
          loading={offers.loading && !offers.data}
          error={offers.data ? undefined : offers.error}
          onRetry={refresh}
        />
        {stopped ? (
          <Notice tone={stopped.failed === 0 ? 'success' : 'error'}>
            {stopped.failed === 0
              ? say(locale, [
                  `Promo arrêtée sur ${stopped.done} produit(s).`,
                  `أُوقف التخفيض على ${stopped.done} منتج.`,
                  `Sale stopped on ${stopped.done} product(s).`,
                ])
              : say(locale, [
                  `${stopped.done} arrêtée(s), ${stopped.failed} non enregistrée(s) : réessayez.`,
                  `أُوقف ${stopped.done}، ولم يُحفظ ${stopped.failed}: أعد المحاولة.`,
                  `${stopped.done} stopped, ${stopped.failed} not saved: try again.`,
                ])}
          </Notice>
        ) : null}
        {offers.data && live.length === 0 ? (
          <Empty
            icon="pricetags-outline"
            text={say(locale, [
              'Aucun produit en ligne : une promo se met sur un produit en ligne.',
              'لا يوجد منتج منشور: التخفيض يكون على منتج منشور.',
              'No product online: a sale goes on a product that is online.',
            ])}
            action={{
              label: say(locale, ['Voir mon catalogue', 'عرض الكتالوج', 'See my catalogue']),
              onPress: () => router.navigate('/catalog'),
            }}
          />
        ) : null}
        {onSale.length > 0 ? (
          <Section title={say(locale, ['En promo', 'في التخفيض', 'On sale'])}>
            <View style={styles.list}>{onSale.map(row)}</View>
          </Section>
        ) : null}
        {others.length > 0 ? (
          <Section
            title={say(locale, ['Mes autres produits', 'منتجاتي الأخرى', 'My other products'])}
          >
            <View style={styles.list}>{others.map(row)}</View>
          </Section>
        ) : null}
      </Screen>
      {sheet ? (
        <PromoSheet
          offers={chosen}
          names={name}
          onClose={() => {
            setSheet(false);
            setPicked(new Set());
            refresh();
          }}
          onDone={() => undefined}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 4,
    backgroundColor: colors.card,
  },
  rowOn: { borderColor: colors.primary, backgroundColor: '#f5f8ff' },
  photo: { width: 60, height: 60, borderRadius: 10, backgroundColor: colors.surface },
  grow: { flex: 1, gap: 3 },
  name: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: colors.ink },
  prices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 },
  price: { fontSize: 15, fontWeight: '800', color: colors.ink },
  sale: { fontSize: 15, fontWeight: '800', color: colors.danger },
  was: { fontSize: 13, color: colors.muted, textDecorationLine: 'line-through' },
  until: { fontSize: 13, fontWeight: '700', color: colors.danger },
});
