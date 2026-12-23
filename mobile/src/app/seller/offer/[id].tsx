import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import {
  Badge,
  Button,
  Card,
  Checkbox,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SwitchRow,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars } from '@/lib/collections';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import {
  algiersDay,
  discountPercent,
  parsePromotion,
  percentPrice,
  promoWindow,
} from '@/lib/promotion';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { CatalogEntry, SellerOffer } from '@/lib/types';
import { OptionChips } from '@/components/option-chips';
import { useRequest } from '@/lib/use-request';
import { parsePreorder } from '@/lib/preorder';
import { packFormCopy, parsePacks, type PackRow } from '@/lib/packs';

/** Creates an offer on a catalogue product (`/seller/offer/new?productId=`) or edits one. */
export default function OfferScreen() {
  // `slug`: a published product chosen in « Vous vendez déjà ce produit ? » (2026-12-11).
  const { id, productId, slug } = useLocalSearchParams<{
    id: string;
    productId?: string;
    slug?: string;
  }>();
  const { t, locale } = useI18n();
  const session = useSession();
  const isNew = id === 'new';
  const offer = useRequest(isNew ? null : `offer:${id}`, () =>
    session.request<SellerOffer>(`/api/v1/seller/offers/${encodeURIComponent(id)}`),
  );
  const catalog = useRequest('catalog-entries', () =>
    session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
  );
  const published = useRequest(isNew && slug ? `published:${slug}` : null, () =>
    session.request<CatalogEntry & { offers?: unknown }>(
      `/api/v1/catalog/products/${encodeURIComponent(slug ?? '')}`,
    ),
  );
  const own = catalog.data?.items.find(
    (item) => item.id === (offer.data?.productId ?? productId ?? published.data?.id),
  );
  const product = own ?? published.data;
  // Another shop's product: the API checks it is published before taking the offer.
  const fromCatalog = isNew && Boolean(published.data) && !own && Boolean(catalog.data);

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? t.catalog.newOffer : t.catalog.offers }} />
      <LoadState
        loading={(!isNew && offer.loading && !offer.data) || (catalog.loading && !catalog.data)}
        error={offer.data || isNew ? undefined : offer.error}
        onRetry={() => void offer.reload()}
      />
      {product ? <ScreenHeader title={localized(product.title, locale)} /> : null}
      {offer.data ? (
        <Badge
          label={offer.data.status === 'APPROVED' ? t.catalog.online : t.catalog[offer.data.status]}
          tone={
            offer.data.status === 'APPROVED'
              ? 'good'
              : offer.data.status === 'PENDING_REVIEW'
                ? 'wait'
                : 'bad'
          }
        />
      ) : null}
      {offer.data?.status === 'REJECTED' && offer.data.rejectionReason ? (
        <Notice tone="error">
          {fill(t.catalog.rejectedReason, { reason: offer.data.rejectionReason })}
        </Notice>
      ) : null}
      {(isNew && (!slug || product)) || offer.data ? (
        // Keyed by offer (not version): after a save the form keeps its "saved" confirmation
        // and the next save uses the reloaded version.
        <OfferForm
          key={offer.data ? offer.data.id : 'new'}
          offer={offer.data ?? null}
          productId={offer.data?.productId ?? productId ?? published.data?.id ?? ''}
          product={product}
          fromCatalog={fromCatalog}
          onSaved={(saved) => {
            if (isNew) router.replace(`/seller/offer/${saved.id}`);
            else void offer.reload();
          }}
        />
      ) : null}
      {offer.data && offer.data.status !== 'WITHDRAWN' ? (
        <OfferVisibility offer={offer.data} onChanged={() => void offer.reload()} />
      ) : null}
    </Screen>
  );
}

function OfferForm({
  offer,
  productId,
  product,
  fromCatalog,
  onSaved,
}: {
  readonly offer: SellerOffer | null;
  readonly productId: string;
  readonly fromCatalog: boolean;
  /** The catalogue product: its options (sizes, colours) when it has some. */
  readonly product: CatalogEntry | undefined;
  readonly onSaved: (offer: SellerOffer) => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [price, setPrice] = useState(offer ? dinarsText(offer.priceMinor) : '');
  const [stock, setStock] = useState(offer ? String(offer.availableQuantity) : '');
  const [handling, setHandling] = useState(offer ? String(offer.handlingDays) : '2');
  const [hasPacks, setHasPacks] = useState(Boolean(offer?.packs?.length));
  const [sellsUnit, setSellsUnit] = useState(offer?.sellsUnit !== false);
  const [packRows, setPackRows] = useState<PackRow[]>(() =>
    offer?.packs?.length
      ? offer.packs.map((pack) => ({ size: String(pack.size), price: dinarsText(pack.priceMinor) }))
      : [{ size: '', price: '' }],
  );
  const k = packFormCopy[locale];
  // Pre-order: not in stock yet (often imported); buyers accept the estimated window.
  const [isPreorder, setIsPreorder] = useState(Boolean(offer?.preorder));
  const [preMin, setPreMin] = useState(offer?.preorder ? String(offer.preorder.minDays) : '');
  const [preMax, setPreMax] = useState(offer?.preorder ? String(offer.preorder.maxDays) : '');
  const [preOrigin, setPreOrigin] = useState(offer?.preorder?.origin ?? '');
  const [preDeposit, setPreDeposit] = useState(
    offer?.preorder?.depositPercent ? String(offer.preorder.depositPercent) : '',
  );
  // Promotion: a lower price for a dated window; shoppers see both prices.
  const [isPromo, setIsPromo] = useState(Boolean(offer?.promotion));
  const [promoPrice, setPromoPrice] = useState(
    offer?.promotion ? dinarsText(offer.promotion.priceMinor) : '',
  );
  const [promoStart, setPromoStart] = useState(
    offer?.promotion ? algiersDay(offer.promotion.startsAt) : '',
  );
  const [promoEnd, setPromoEnd] = useState(
    offer?.promotion ? algiersDay(offer.promotion.endsAt) : '',
  );
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // A new offer on a product with options sells one of them, chosen here (fixed afterwards).
  const options = !offer && product?.variants?.length ? product.variants : [];
  const [variantId, setVariantId] = useState<string | null>(null);

  const priceMinor = parseDinars(price);
  const quantity = /^\d{1,7}$/.test(stock.trim()) ? Number(stock.trim()) : null;
  const days =
    /^\d{1,2}$/.test(handling.trim()) && Number(handling.trim()) <= 30
      ? Number(handling.trim())
      : null;
  const preorder = parsePreorder(isPreorder, preMin, preMax, preOrigin, preDeposit);
  const promotion = parsePromotion(isPromo, promoPrice, promoStart, promoEnd, priceMinor);
  const packs = parsePacks(hasPacks, packRows, sellsUnit, parseDinars);
  const valid =
    packs !== 'invalid' &&
    promotion !== 'invalid' &&
    priceMinor !== null &&
    priceMinor > 0 &&
    quantity !== null &&
    days !== null &&
    preorder !== 'invalid' &&
    (options.length === 0 || variantId !== null);
  const saveState = useSaved(
    {
      price,
      stock,
      handling,
      isPreorder,
      preMin,
      preMax,
      preOrigin,
      preDeposit,
      isPromo,
      promoPrice,
      promoStart,
      promoEnd,
      variantId,
      hasPacks,
      sellsUnit,
      packRows,
    },
    !!offer,
  );

  async function save() {
    setShowErrors(true);
    if (!valid) return;
    setBusy(true);
    setFailure(null);
    setSaved(false);
    const sent = saveState.values;
    try {
      const result = offer
        ? await session.request<SellerOffer>(`/api/v1/seller/offers/${offer.id}`, {
            body: {
              priceMinor,
              availableQuantity: quantity,
              handlingDays: days,
              // Always sent, so an edit here never silently changes the pre-order terms.
              preorder,
              promotion,
              ...packs,
              expectedVersion: offer.rowVersion,
            },
          })
        : await session.request<SellerOffer>('/api/v1/seller/offers', {
            body: {
              productId,
              ...(fromCatalog ? { fromCatalog: true } : {}),
              ...(variantId ? { variantId } : {}),
              priceMinor,
              availableQuantity: quantity,
              handlingDays: days,
              preorder,
              promotion,
              ...packs,
              // Delivery is charged from the seller's delivery zones, not per offer.
              deliveryFeeMinor: 0,
            },
          });
      setSaved(true);
      saveState.markSaved(sent);
      onSaved(result);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const shownPromo = promotion && promotion !== 'invalid' && priceMinor ? promotion : null;
  const setWindow = (days: number) => {
    const w = promoWindow(new Date(), days);
    setPromoStart(w.start);
    setPromoEnd(w.end);
  };
  return (
    <>
      <Section title={words('Prix et stock', 'السعر والمخزون', 'Price and stock')}>
        <Card>
          {options.length > 0 && product?.variantKind ? (
            <>
              <Text style={text.heading}>{t.variants[product.variantKind]}</Text>
              <Text style={text.muted}>{t.variants.oneOfferEach}</Text>
              <OptionChips variants={options} selected={variantId} onSelect={setVariantId} />
              {showErrors && variantId === null ? (
                <Notice tone="error">{t.variants.required}</Notice>
              ) : null}
            </>
          ) : null}
          {offer?.variantLabel && product?.variantKind ? (
            <Text style={text.body}>
              {fill(t.variants.chosen, {
                kind: t.variants[product.variantKind],
                label: offer.variantLabel,
              })}
            </Text>
          ) : null}
          <Field
            label={t.catalog.price}
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            error={showErrors && (priceMinor === null || priceMinor <= 0)}
          />
          <Field
            label={t.catalog.stock}
            value={stock}
            onChangeText={setStock}
            keyboardType="number-pad"
            error={showErrors && quantity === null}
          />
          <Field
            label={t.catalog.handling}
            value={handling}
            onChangeText={setHandling}
            keyboardType="number-pad"
            error={showErrors && days === null}
          />
        </Card>
      </Section>
      <Section title={words('Promotion', 'تخفيض', 'Promotion')}>
        <Card>
          <SwitchRow
            value={isPromo}
            label={t.promo.toggle}
            detail={t.promo.help}
            onToggle={() => setIsPromo((value) => !value)}
          />
          {isPromo ? (
            <>
              <Text style={styles.small}>
                {words('Remise rapide', 'تخفيض سريع', 'Quick discount')}
              </Text>
              <View style={styles.chips}>
                {[10, 15, 20, 30].map((pct) => {
                  const value = percentPrice(priceMinor, pct);
                  return (
                    <Pressable
                      key={pct}
                      accessibilityRole="button"
                      disabled={value === null || value <= 0}
                      onPress={() => value !== null && setPromoPrice(dinarsText(value))}
                      style={[styles.chip, value === null && styles.chipOff]}
                    >
                      <Text style={styles.chipText}>{`−${pct} %`}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Field
                label={t.promo.price}
                value={promoPrice}
                onChangeText={setPromoPrice}
                keyboardType="decimal-pad"
                error={showErrors && promotion === 'invalid'}
              />
              <Text style={styles.small}>{words('Durée', 'المدة', 'Length')}</Text>
              <View style={styles.chips}>
                {(
                  [
                    [3, words('3 jours', '3 أيام', '3 days')],
                    [7, words('1 semaine', 'أسبوع', '1 week')],
                    [14, words('2 semaines', 'أسبوعان', '2 weeks')],
                    [30, words('1 mois', 'شهر', '1 month')],
                  ] as const
                ).map(([n, label]) => (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    onPress={() => setWindow(n)}
                    style={styles.chip}
                  >
                    <Text style={styles.chipText}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.pair}>
                <View style={styles.grow}>
                  <Field
                    label={t.promo.start}
                    value={promoStart}
                    onChangeText={setPromoStart}
                    placeholder="2026-12-01"
                    error={showErrors && promotion === 'invalid'}
                  />
                </View>
                <View style={styles.grow}>
                  <Field
                    label={t.promo.end}
                    value={promoEnd}
                    onChangeText={setPromoEnd}
                    placeholder="2026-12-15"
                    error={showErrors && promotion === 'invalid'}
                  />
                </View>
              </View>
              {shownPromo && priceMinor ? (
                <View style={styles.preview}>
                  <Text style={styles.small}>
                    {words('Vos clients verront', 'سيرى زبائنك', 'Customers will see')}
                  </Text>
                  <View style={styles.previewLine}>
                    <Text style={styles.promoPrice}>
                      {formatMoney(shownPromo.priceMinor, locale)}
                    </Text>
                    <Text style={styles.was}>{formatMoney(priceMinor, locale)}</Text>
                    <Text style={styles.cut}>
                      {`−${discountPercent(shownPromo.priceMinor, priceMinor)} %`}
                    </Text>
                  </View>
                  <Text style={text.muted}>
                    {fill(t.promo.until, { date: formatDate(shownPromo.endsAt, locale) })}
                  </Text>
                </View>
              ) : null}
              {showErrors && promotion === 'invalid' ? (
                <Notice tone="error">{t.promo.invalid}</Notice>
              ) : null}
            </>
          ) : null}
        </Card>
      </Section>
      <Section
        title={words('Packs et précommande', 'العبوات والطلب المسبق', 'Packs and pre-order')}
      >
        <Card>
          <Checkbox
            checked={hasPacks}
            label={k.toggle}
            onToggle={() => setHasPacks((value) => !value)}
          />
          {hasPacks ? (
            <>
              <Text style={text.muted}>{k.help}</Text>
              <Checkbox
                checked={sellsUnit}
                label={k.unit}
                onToggle={() => setSellsUnit((value) => !value)}
              />
              {packRows.map((row, index) => (
                <Card key={index}>
                  <Field
                    label={`${k.pieces} (${index + 1})`}
                    value={row.size}
                    maxLength={3}
                    keyboardType="number-pad"
                    error={showErrors && packs === 'invalid'}
                    onChangeText={(size) =>
                      setPackRows((rows) =>
                        rows.map((value, i) => (i === index ? { ...value, size } : value)),
                      )
                    }
                  />
                  <Field
                    label={`${k.price} (${index + 1})`}
                    value={row.price}
                    keyboardType="decimal-pad"
                    error={showErrors && packs === 'invalid'}
                    onChangeText={(price) =>
                      setPackRows((rows) =>
                        rows.map((value, i) => (i === index ? { ...value, price } : value)),
                      )
                    }
                  />
                </Card>
              ))}
              {packRows.length < 3 ? (
                <Button
                  label={k.add}
                  onPress={() => setPackRows((rows) => [...rows, { size: '', price: '' }])}
                />
              ) : null}
              {showErrors && packs === 'invalid' ? <Notice tone="error">{k.invalid}</Notice> : null}
            </>
          ) : null}
          <Checkbox
            checked={isPreorder}
            label={t.preorder.toggle}
            onToggle={() => setIsPreorder((value) => !value)}
          />
          {isPreorder ? (
            <>
              <Text style={text.muted}>{t.preorder.help}</Text>
              <Field
                label={t.preorder.minDays}
                value={preMin}
                onChangeText={setPreMin}
                keyboardType="number-pad"
                error={showErrors && preorder === 'invalid'}
              />
              <Field
                label={t.preorder.maxDays}
                value={preMax}
                onChangeText={setPreMax}
                keyboardType="number-pad"
                error={showErrors && preorder === 'invalid'}
              />
              <Field label={t.preorder.originField} value={preOrigin} onChangeText={setPreOrigin} />
              <Field
                label={t.preorder.depositField}
                value={preDeposit}
                onChangeText={setPreDeposit}
                keyboardType="number-pad"
                error={showErrors && preorder === 'invalid'}
              />
              {showErrors && preorder === 'invalid' ? (
                <Notice tone="error">{t.preorder.invalid}</Notice>
              ) : null}
            </>
          ) : null}
        </Card>
      </Section>
      <Card>
        {!offer ? <Text style={text.muted}>{t.catalog.offerNote}</Text> : null}
        {showErrors && !valid ? <Notice tone="error">{t.catalog.invalid}</Notice> : null}
        {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
        {saved ? <Notice tone="success">{t.common.saved}</Notice> : null}
        <Button
          label={t.catalog.saveOffer}
          variant="strong"
          busy={busy}
          saved={saveState.saved}
          onPress={() => void save()}
        />
      </Card>
    </>
  );
}

/**
 * « Masquer de la boutique » / « Remettre en vente » and « Supprimer » (after a confirmation) for
 * one of the shop's offers (owner, 2026-12-18).
 */
function OfferVisibility({ offer, onChanged }: { offer: SellerOffer; onChanged: () => void }) {
  const { t } = useI18n();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorCode> | null>(null);
  async function act(action: 'HIDE' | 'SHOW' | 'DELETE') {
    setBusy(true);
    setFailure(null);
    try {
      await session.request<SellerOffer>(
        `/api/v1/seller/offers/${encodeURIComponent(offer.id)}/visibility`,
        { body: { action, expectedVersion: offer.rowVersion } },
      );
      if (action === 'DELETE') router.back();
      else onChanged();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }
  const hidden = offer.status === 'PAUSED';
  return (
    <Card>
      {hidden ? <Notice>{t.catalog.hiddenNote}</Notice> : null}
      {offer.status === 'APPROVED' || hidden ? (
        <Button
          label={hidden ? t.catalog.show : t.catalog.hide}
          variant="secondary"
          busy={busy}
          onPress={() => void act(hidden ? 'SHOW' : 'HIDE')}
        />
      ) : null}
      <Button
        label={t.catalog.remove}
        variant="danger"
        busy={busy}
        onPress={() =>
          Alert.alert(t.catalog.removeTitle, t.catalog.removeBody, [
            { text: t.catalog.cancel, style: 'cancel' },
            { text: t.catalog.remove, style: 'destructive', onPress: () => void act('DELETE') },
          ])
        }
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pair: { flexDirection: 'row', gap: 10 },
  small: { fontSize: 13, fontWeight: '700', color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipOff: { opacity: 0.4 },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  preview: { backgroundColor: colors.page, borderRadius: 12, padding: 12, gap: 4 },
  previewLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  promoPrice: { fontSize: 20, fontWeight: '800', color: colors.ink },
  was: { fontSize: 15, color: colors.muted, textDecorationLine: 'line-through' },
  cut: { fontSize: 14, fontWeight: '800', color: colors.danger },
});
