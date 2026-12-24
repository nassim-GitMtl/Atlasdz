import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { DayField, DaysField } from '@/components/day-field';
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
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { addDays } from '@/lib/calendar';
import { dinarsText, parseDinars } from '@/lib/collections';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import {
  algiersDay,
  discountPercent,
  endsInLabel,
  parsePromotion,
  percentPrice,
  PROMO_DAYS,
  PROMO_PERCENTS,
  promotionMaxPrice,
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
  // « Autre prix »: a price typed by hand instead of a −x % chip.
  const [custom, setCustom] = useState(() => {
    const p = offer?.promotion;
    return (
      Boolean(p) &&
      !PROMO_PERCENTS.some((n) => percentPrice(offer?.priceMinor ?? null, n) === p?.priceMinor)
    );
  });
  const [showDates, setShowDates] = useState(false);
  const [showMore, setShowMore] = useState(Boolean(offer?.packs?.length || offer?.preorder));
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
  const baseValid =
    packs !== 'invalid' &&
    priceMinor !== null &&
    priceMinor > 0 &&
    quantity !== null &&
    days !== null &&
    preorder !== 'invalid' &&
    (options.length === 0 || variantId !== null);
  const valid = baseValid && promotion !== 'invalid';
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

  /** `withoutPromo`: the secondary « Enregistrer » next to « Lancer la promo » keeps the offer
   * without starting the promotion still being prepared. */
  async function save(withoutPromo = false) {
    setShowErrors(true);
    if (!(withoutPromo ? baseValid : valid) || packs === 'invalid') return;
    const promotionSent = withoutPromo ? null : promotion;
    if (withoutPromo) setIsPromo(false);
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
              promotion: promotionSent,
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
              promotion: promotionSent,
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
  const promoMinor = parseDinars(promoPrice);
  const referenceMinor = offer?.promotionReferenceMinor ?? priceMinor ?? 0;
  const endsIn = shownPromo ? endsInLabel(shownPromo.endsAt, locale) : null;
  // A new promotion (not saved yet) gets the red « Lancer la promo » of the approved canvas.
  const launching = isPromo && !offer?.promotion && !saveState.saved;
  const today = algiersDay(new Date().toISOString());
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
          <DaysField
            label={t.catalog.handling}
            value={handling}
            onChange={setHandling}
            min={0}
            max={30}
            error={showErrors && days === null}
          />
        </Card>
      </Section>
      <Section title={words('Promotion', 'تخفيض', 'Promotion')}>
        <Card>
          <View style={styles.promoHead}>
            <Text style={text.muted}>{t.promo.help}</Text>
            <Badge
              label={
                isPromo
                  ? words('En promo', 'في التخفيض', 'On sale')
                  : words('Aucune', 'لا يوجد', 'None')
              }
              tone={isPromo ? 'good' : 'neutral'}
            />
          </View>
          <Text style={styles.small}>{words('Remise', 'التخفيض', 'Discount')}</Text>
          <View style={styles.chips}>
            {PROMO_PERCENTS.map((pct) => {
              const value = percentPrice(priceMinor, pct);
              const on = isPromo && !custom && value !== null && promoMinor === value;
              return (
                <Pressable
                  key={pct}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  disabled={value === null}
                  onPress={() => {
                    if (value === null) return;
                    setIsPromo(true);
                    setCustom(false);
                    setPromoPrice(dinarsText(value));
                    if (!promoEnd) setWindow(7);
                  }}
                  style={[styles.chip, on && styles.chipOn, value === null && styles.chipOff]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{`−${pct} %`}</Text>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isPromo && custom }}
              onPress={() => {
                setIsPromo(true);
                setCustom(true);
                if (!promoEnd) setWindow(7);
              }}
              style={[styles.chip, styles.chipDashed, isPromo && custom && styles.chipOn]}
            >
              <Text style={[styles.chipText, isPromo && custom && styles.chipTextOn]}>
                {words('Autre prix', 'سعر آخر', 'Other price')}
              </Text>
            </Pressable>
          </View>
          {isPromo ? (
            <>
              {custom ? (
                <Field
                  label={t.promo.price}
                  value={promoPrice}
                  onChangeText={setPromoPrice}
                  keyboardType="decimal-pad"
                  error={showErrors && promotion === 'invalid'}
                />
              ) : null}
              <Text style={styles.small}>{words('Durée', 'المدة', 'Length')}</Text>
              <View style={styles.chips}>
                {PROMO_DAYS.map((n) => {
                  const w = promoWindow(new Date(), n);
                  const on = promoStart === w.start && promoEnd === w.end;
                  return (
                    <Pressable
                      key={n}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      onPress={() => setWindow(n)}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {durationLabel(n, words)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {shownPromo ? (
                <Text style={text.body}>
                  {words(
                    'Jusqu’au {d} à 23 h 59',
                    'حتى {d} على 23:59',
                    'Until {d} at 23:59',
                  ).replace('{d}', formatDate(shownPromo.endsAt, locale))}
                </Text>
              ) : null}
              <Pressable accessibilityRole="button" onPress={() => setShowDates((v) => !v)}>
                <Text style={styles.link}>
                  {words('Changer les dates', 'تغيير التواريخ', 'Change the dates')}
                </Text>
              </Pressable>
              {showDates ? (
                <View style={styles.pair}>
                  <View style={styles.grow}>
                    <DayField
                      label={t.promo.start}
                      value={promoStart}
                      min={today}
                      onChange={(day) => {
                        setPromoStart(day);
                        // The last day follows: never before the first, 90 days at most.
                        if (promoEnd < day) setPromoEnd(day);
                        else if (promoEnd > addDays(day, 89)) setPromoEnd(addDays(day, 89));
                      }}
                      error={showErrors && promotion === 'invalid'}
                    />
                  </View>
                  <View style={styles.grow}>
                    <DayField
                      label={t.promo.end}
                      value={promoEnd}
                      min={promoStart > today ? promoStart : today}
                      max={addDays(promoStart || today, 89)}
                      onChange={setPromoEnd}
                      error={showErrors && promotion === 'invalid'}
                    />
                  </View>
                </View>
              ) : null}
              {shownPromo && priceMinor ? (
                <View style={styles.preview}>
                  <Text style={styles.small}>
                    {words('Vos clients verront', 'سيرى زبائنك', 'Customers will see')}
                  </Text>
                  <View style={styles.previewLine}>
                    <Text style={styles.badgeRed}>
                      {`−${discountPercent(shownPromo.priceMinor, priceMinor)} %`}
                    </Text>
                    <Text style={styles.promoPrice}>
                      {formatMoney(shownPromo.priceMinor, locale)}
                    </Text>
                    <Text style={styles.was}>{formatMoney(priceMinor, locale)}</Text>
                  </View>
                  {endsIn ? (
                    <Text style={text.muted}>
                      {words('Se termine dans {t}', 'ينتهي بعد {t}', 'Ends in {t}').replace(
                        '{t}',
                        endsIn,
                      )}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {priceMinor && promoMinor !== null && promoMinor < priceMinor ? (
                <View style={styles.infoBox}>
                  <Text style={text.body}>
                    {words(
                      'Vous touchez {cut} de moins par pièce. Minimum autorisé : {max} ou moins (5 % sous le prix de référence {ref}).',
                      'تحصل على {cut} أقل لكل قطعة. المسموح: {max} أو أقل (5 % تحت السعر المرجعي {ref}).',
                      'You get {cut} less per piece. Allowed: {max} or less (5 % under the reference price {ref}).',
                    )
                      .replace('{cut}', formatMoney(priceMinor - promoMinor, locale))
                      .replace('{max}', formatMoney(promotionMaxPrice(referenceMinor), locale))
                      .replace('{ref}', formatMoney(referenceMinor, locale))}
                  </Text>
                </View>
              ) : null}
              {showErrors && promotion === 'invalid' ? (
                <Notice tone="error">{t.promo.invalid}</Notice>
              ) : null}
              {offer?.promotion ? (
                <Button
                  label={words('Arrêter la promo', 'إيقاف التخفيض', 'Stop the promotion')}
                  variant="secondary"
                  onPress={() => setIsPromo(false)}
                />
              ) : null}
            </>
          ) : null}
        </Card>
      </Section>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showMore }}
        onPress={() => setShowMore((v) => !v)}
        style={styles.moreRow}
      >
        <Text style={text.heading}>
          {words('Précommande, lots', 'الطلب المسبق، العبوات', 'Pre-order, packs')}
        </Text>
        <Text style={text.heading}>{showMore ? '⌃' : '›'}</Text>
      </Pressable>
      {showMore ? (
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
                {showErrors && packs === 'invalid' ? (
                  <Notice tone="error">{k.invalid}</Notice>
                ) : null}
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
                <DaysField
                  label={t.preorder.minDays}
                  value={preMin}
                  onChange={(value) => {
                    setPreMin(value);
                    if (preMax && Number(preMax) < Number(value)) setPreMax(value);
                  }}
                  min={1}
                  max={180}
                  error={showErrors && preorder === 'invalid'}
                />
                <DaysField
                  label={t.preorder.maxDays}
                  value={preMax}
                  onChange={setPreMax}
                  min={Number(preMin) || 1}
                  max={180}
                  error={showErrors && preorder === 'invalid'}
                />
                <Field
                  label={t.preorder.originField}
                  value={preOrigin}
                  onChangeText={setPreOrigin}
                />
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
      ) : null}
      <Card>
        {!offer ? <Text style={text.muted}>{t.catalog.offerNote}</Text> : null}
        {showErrors && !valid ? <Notice tone="error">{t.catalog.invalid}</Notice> : null}
        {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
        {saved ? <Notice tone="success">{t.common.saved}</Notice> : null}
        {launching ? (
          <View style={styles.pair}>
            <View style={styles.grow}>
              <Button
                label={t.common.save}
                variant="secondary"
                busy={busy}
                onPress={() => void save(true)}
              />
            </View>
            <View style={styles.grow}>
              <Button
                label={words('Lancer la promo', 'إطلاق التخفيض', 'Start the promotion')}
                variant="danger"
                busy={busy}
                onPress={() => void save()}
              />
            </View>
          </View>
        ) : (
          <Button
            label={t.catalog.saveOffer}
            variant="strong"
            busy={busy}
            saved={saveState.saved}
            onPress={() => void save()}
          />
        )}
      </Card>
    </>
  );
}

/** « 3 jours », « 1 semaine »… for the duration chips. */
function durationLabel(n: number, words: (fr: string, ar: string, en: string) => string) {
  if (n === 7) return words('1 semaine', 'أسبوع', '1 week');
  if (n === 14) return words('2 semaines', 'أسبوعان', '2 weeks');
  if (n === 30) return words('1 mois', 'شهر', '1 month');
  return words(`${n} jours`, `${n} أيام`, `${n} days`);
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
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipTextOn: { color: '#ffffff' },
  chipDashed: { borderStyle: 'dashed' },
  promoHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    justifyContent: 'space-between',
  },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary, textDecorationLine: 'underline' },
  badgeRed: {
    backgroundColor: '#d0103a',
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 13,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  infoBox: { backgroundColor: '#f3f6ff', borderRadius: 12, padding: 12 },
  moreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderRadius: 12,
  },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  preview: { backgroundColor: colors.page, borderRadius: 12, padding: 12, gap: 4 },
  previewLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  promoPrice: { fontSize: 20, fontWeight: '800', color: '#b00d33' },
  was: { fontSize: 15, color: colors.muted, textDecorationLine: 'line-through' },
  cut: { fontSize: 14, fontWeight: '800', color: colors.danger },
});
