import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DayField } from '@/components/day-field';
import { PlacePicker } from '@/components/place-picker';
import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  Segmented,
  SwitchRow,
  text,
} from '@/components/ui';
import {
  AD_HINTS,
  AD_KINDS,
  AD_NAMES,
  adAllowed,
  adLengths,
  adQuote,
  adRequest,
  adUnitMinor,
  byWeek,
  freePlaces,
  type AdKind,
} from '@/lib/ads';
import { ApiError } from '@/lib/api';
import { addDays } from '@/lib/calendar';
import { withVariant } from '@/lib/collections';
import { dayText, formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { algiersDay } from '@/lib/promotion';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { AdPromotion, CatalogEntry, Locale, SellerBilling, SellerOffer } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type Words = readonly [string, string, string];
const STATES: Record<
  AdPromotion['status'],
  { readonly words: Words; readonly tone: 'neutral' | 'good' | 'bad' | 'wait' }
> = {
  REQUESTED: { words: ['À valider', 'قيد المراجعة', 'Waiting'], tone: 'wait' },
  SCHEDULED: { words: ['Prévue', 'مبرمج', 'Planned'], tone: 'wait' },
  ACTIVE: { words: ['En cours', 'جارٍ', 'Running'], tone: 'good' },
  ENDED: { words: ['Terminée', 'انتهى', 'Ended'], tone: 'neutral' },
  REJECTED: { words: ['Refusée', 'مرفوض', 'Refused'], tone: 'bad' },
  CANCELLED: { words: ['Annulée', 'أُلغي', 'Cancelled'], tone: 'neutral' },
};
/** Why shoppers don't see it now, said with what to do. */
/** A place whose price is 0 (set in the admin) is simply free. */
const FREE: Words = ['Gratuit', 'مجاني', 'Free'];

const HIDDEN: Record<NonNullable<AdPromotion['notShownReason']>, Words> = {
  NO_STOCK: [
    'Aucun produit en stock : votre boutique n’apparaît plus. Ajoutez du stock.',
    'لا يوجد منتج متوفر: متجرك لم يعد يظهر. أضف مخزونًا.',
    'No product in stock: your shop is not shown. Add stock.',
  ],
  PRODUCT_UNAVAILABLE: [
    'Produit épuisé ou retiré : il n’apparaît plus. Ajoutez du stock.',
    'المنتج نافد أو مسحوب: لم يعد يظهر. أضف مخزونًا.',
    'Product sold out or removed: it is not shown. Add stock.',
  ],
  SHOP_PAUSED: [
    'Boutique en pause (facture impayée) : rien n’est montré jusqu’au paiement.',
    'المتجر متوقف (فاتورة غير مدفوعة): لا يظهر شيء حتى الدفع.',
    'Shop paused (unpaid bill): nothing is shown until it is paid.',
  ],
  SHOP_HOLIDAY: [
    'Boutique en congé : rien n’est montré jusqu’à votre retour.',
    'المتجر في عطلة: لا يظهر شيء حتى عودتك.',
    'Shop on holiday: nothing is shown until you are back.',
  ],
  SHOP_NOT_APPROVED: [
    'Boutique non validée : rien n’est montré.',
    'المتجر غير مقبول: لا يظهر شيء.',
    'Shop not approved: nothing is shown.',
  ],
};

/** Said in the seller's words, whatever the API refused. */
function refusal(error: unknown, locale: Locale): string {
  const reason = error instanceof ApiError ? error.reason : undefined;
  if (reason === 'PLACE_FULL')
    return say(locale, [
      'Cet emplacement vient d’être réservé. Choisissez-en un autre.',
      'تم حجز هذا الموضع للتو. اختر موضعًا آخر.',
      'This place was just taken. Choose another.',
    ]);
  if (reason === 'ALREADY_PROMOTED')
    return say(locale, [
      'Ce produit est déjà mis en avant ici (ou en attente).',
      'هذا المنتج مُبرز هنا بالفعل (أو قيد الانتظار).',
      'This product is already promoted here (or waiting).',
    ]);
  if (reason === 'OUT_OF_STOCK')
    return say(locale, [
      'Produit en rupture : remettez du stock d’abord.',
      'المنتج نافد: أضف مخزونًا أولًا.',
      'Out of stock: restock it first.',
    ]);
  return say(locale, [
    'Non enregistré, réessayez dans un instant.',
    'لم يُحفظ، أعد المحاولة بعد قليل.',
    'Not saved, try again in a moment.',
  ]);
}

/** « Mettre en avant » (owner, 2026-12-24): the Seller Center's page, in the app. */
export default function PromoteScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const billing = useRequest('seller-billing', () =>
    session.request<SellerBilling>('/api/v1/seller/billing'),
  );
  const offers = useRequest('catalog-offers', () =>
    session.request<{ items: SellerOffer[] }>('/api/v1/seller/offers'),
  );
  const catalog = useRequest('catalog-entries', () =>
    session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
  );
  const reload = () => void Promise.all([billing.reload(), offers.reload(), catalog.reload()]);
  const ready = billing.data && offers.data && catalog.data;
  return (
    <Screen refreshing={billing.loading && !!ready} onRefresh={reload}>
      <ScreenHeader
        subtitle={say(locale, [
          'Votre produit en tête, marqué « Sponsorisé ». Payé avec votre facture du mois.',
          'منتجك في المقدمة، مع إشارة « مموّل ». يُدفع مع فاتورة الشهر.',
          'Your product first, marked “Sponsored”. Paid with your monthly bill.',
        ])}
      />
      <LoadState
        loading={!ready && (billing.loading || offers.loading || catalog.loading)}
        error={ready ? undefined : (billing.error ?? offers.error ?? catalog.error)}
        onRetry={reload}
      />
      {billing.data && offers.data && catalog.data ? (
        <>
          <NewAd
            ads={billing.data}
            offers={offers.data.items
              // Only what is online and in stock can be promoted.
              .filter((offer) => offer.status === 'APPROVED' && offer.availableQuantity > 0)
              .flatMap((offer) => {
                const product = catalog.data?.items.find((item) => item.id === offer.productId);
                return product
                  ? [
                      {
                        id: offer.id,
                        label: withVariant(localized(product.title, locale), offer.variantLabel),
                        categorySlug: product.category.slug,
                      },
                    ]
                  : [];
              })}
            onDone={() => void billing.reload()}
          />
          <Section title={say(locale, ['Vos mises en avant', 'إبرازاتك', 'Your promotions'])}>
            {billing.data.promotions.length === 0 ? (
              <Text style={text.muted}>
                {say(locale, ['Aucune pour l’instant.', 'لا شيء بعد.', 'None yet.'])}
              </Text>
            ) : (
              billing.data.promotions.map((ad) => (
                <AdCard key={ad.promotionId} ad={ad} onDone={() => void billing.reload()} />
              ))
            )}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

function NewAd({
  ads,
  offers,
  onDone,
}: {
  readonly ads: SellerBilling;
  readonly offers: readonly {
    readonly id: string;
    readonly label: string;
    readonly categorySlug: string;
  }[];
  readonly onDone: () => void;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const kinds = AD_KINDS.filter(
    (kind) => adAllowed(ads, kind) && (kind === 'SHOP' || offers.length > 0),
  );
  const [chosenKind, setKind] = useState<AdKind | null>(null);
  const [offerId, setOfferId] = useState<string | null>(null);
  const offer = offers.find((item) => item.id === offerId) ?? offers[0] ?? null;
  // The first place still free, until the shop chooses one.
  const kind =
    chosenKind ??
    kinds.find((item) => freePlaces(ads, item, offer?.categorySlug ?? null) !== 0) ??
    kinds[0];
  const [length, setLength] = useState(7);
  const [startsOn, setStartsOn] = useState('');
  const [autoRenew, setAutoRenew] = useState(false);
  const [headline, setHeadline] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const today = algiersDay(new Date().toISOString());

  if (!kind)
    return (
      <Notice>
        {say(locale, [
          'Aucun produit en ligne et en stock à mettre en avant pour le moment.',
          'لا يوجد حاليًا منتج منشور ومتوفر لإبرازه.',
          'No product online and in stock to promote for now.',
        ])}
      </Notice>
    );
  const days = adLengths(kind).includes(length) ? length : 7;
  const quote = adQuote(ads, kind, days);
  const full = freePlaces(ads, kind, offer?.categorySlug ?? null) === 0;
  const request = adRequest(kind, {
    offerId: offer?.id ?? null,
    days,
    startsOn,
    autoRenew,
    headline,
  });
  const edited = () => {
    setSent(false);
    setFailure(null);
  };

  async function send() {
    if (!request) return;
    setBusy(true);
    edited();
    try {
      await session.request('/api/v1/seller/billing/promotions', { body: request });
      setSent(true);
      setStartsOn('');
      setHeadline('');
      onDone();
    } catch (error) {
      setFailure(refusal(error, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={say(locale, ['Nouvelle mise en avant', 'إبراز جديد', 'New promotion'])}>
      <Card>
        {kind !== 'SHOP' ? (
          <PlacePicker
            label={say(locale, ['Produit', 'المنتج', 'Product'])}
            value={offer}
            places={offers}
            onChange={(place) => {
              setOfferId(place.id);
              edited();
            }}
          />
        ) : null}
        <Text style={styles.label}>
          {say(locale, ['Où le montrer', 'أين يظهر', 'Where to show it'])}
        </Text>
        <View style={styles.places} accessibilityRole="radiogroup">
          {kinds.map((item) => {
            const on = item === kind;
            const left = freePlaces(ads, item, offer?.categorySlug ?? null);
            const unit = adUnitMinor(ads, item);
            const cost =
              unit === 0
                ? say(locale, FREE)
                : `${formatMoney(unit, locale)} / ${
                    byWeek(item)
                      ? say(locale, ['semaine', 'أسبوع', 'week'])
                      : say(locale, ['jour', 'يوم', 'day'])
                  }`;
            return (
              <Pressable
                key={item}
                accessibilityRole="radio"
                accessibilityLabel={`${say(locale, AD_NAMES[item])}, ${say(locale, AD_HINTS[item])}, ${cost}`}
                accessibilityState={{ checked: on }}
                aria-checked={on}
                onPress={() => {
                  setKind(item);
                  edited();
                }}
                style={[styles.place, on && styles.placeOn]}
              >
                <Ionicons
                  name={on ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={on ? colors.primary : colors.muted}
                />
                <View style={styles.grow}>
                  <Text style={styles.placeName}>
                    {say(locale, AD_NAMES[item])}
                    {item === 'PACK' && unit > 0
                      ? ` · −${ads.settings.packDiscountBps / 100} %`
                      : ''}
                  </Text>
                  <Text style={styles.hint}>{say(locale, AD_HINTS[item])}</Text>
                  <Text style={styles.price}>{cost}</Text>
                  {left !== null ? (
                    <Text style={left === 0 ? styles.full : styles.hint}>
                      {left === 0
                        ? say(locale, ['Complet pour le moment', 'مكتمل حاليًا', 'Full for now'])
                        : say(locale, [
                            `${left} place(s) disponible(s)`,
                            `${left} موضع متاح`,
                            `${left} place(s) available`,
                          ])}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        {kind === 'BANNER' ? (
          <Field
            label={say(locale, ['Texte de la bannière', 'نص اللافتة', 'Banner text'])}
            value={headline}
            onChangeText={(value) => {
              setHeadline(value);
              edited();
            }}
            maxLength={80}
          />
        ) : null}
        <Text style={styles.label}>{say(locale, ['Durée', 'المدة', 'Length'])}</Text>
        <Segmented<string>
          options={adLengths(kind).map((n) => [
            String(n),
            byWeek(kind)
              ? say(locale, [`${n / 7} sem.`, `${n / 7} أسبوع`, `${n / 7} wk`])
              : say(locale, [`${n} jours`, n <= 10 ? `${n} أيام` : `${n} يومًا`, `${n} days`]),
          ])}
          value={String(days)}
          onChange={(value) => {
            setLength(Number(value));
            edited();
          }}
        />
        <DayField
          label={say(locale, ['Jour de début', 'يوم البداية', 'Start day'])}
          hint={say(locale, [
            'Elle démarre ce jour-là, une fois validée par l’équipe Atlas.',
            'يبدأ في هذا اليوم بعد موافقة فريق أطلس.',
            'It starts that day, once the Atlas team approves it.',
          ])}
          value={startsOn}
          min={today}
          max={addDays(today, 60)}
          onChange={(day) => {
            setStartsOn(day);
            edited();
          }}
        />
        <SwitchRow
          value={autoRenew}
          label={say(locale, [
            'Renouveler automatiquement à la fin',
            'التجديد تلقائيًا عند الانتهاء',
            'Renew automatically at the end',
          ])}
          onToggle={() => {
            setAutoRenew(!autoRenew);
            edited();
          }}
        />
        <View style={styles.total}>
          <Text style={[text.body, styles.grow]}>
            {say(locale, ['Ajouté à votre facture', 'يُضاف إلى فاتورتك', 'Added to your bill'])}
          </Text>
          <Text style={styles.totalPrice}>
            {quote.free
              ? say(locale, ['Offerte avec Pro', 'مجانية مع Pro', 'Free with Pro'])
              : quote.totalMinor === 0
                ? say(locale, FREE)
                : formatMoney(quote.totalMinor, locale)}
          </Text>
        </View>
        {sent ? (
          <Notice tone="success">
            {say(locale, [
              'Demande envoyée. L’équipe Atlas la valide avant qu’elle s’affiche.',
              'أُرسل الطلب. يوافق عليه فريق أطلس قبل ظهوره.',
              'Request sent. The Atlas team approves it before it shows.',
            ])}
          </Notice>
        ) : null}
        {failure ? <Notice tone="error">{failure}</Notice> : null}
        <Button
          label={say(locale, ['Demander la mise en avant', 'طلب الإبراز', 'Request the promotion'])}
          busy={busy}
          disabled={!request || full || sent}
          why={
            full
              ? say(locale, [
                  'Cet emplacement est complet. Choisissez-en un autre.',
                  'هذا الموضع ممتلئ. اختر موضعًا آخر.',
                  'This place is full. Choose another.',
                ])
              : request || sent
                ? null
                : !startsOn
                  ? say(locale, [
                      'Choisissez le jour de début.',
                      'اختر يوم البداية.',
                      'Choose the start day.',
                    ])
                  : say(locale, [
                      'Écrivez le texte de la bannière (3 à 80 caractères).',
                      'اكتب نص اللافتة (من 3 إلى 80 حرفًا).',
                      'Write the banner text (3 to 80 characters).',
                    ])
          }
          onPress={() => void send()}
        />
        <Text style={styles.hint}>
          {say(locale, [
            'Si le produit est épuisé, elle se met en pause et vos jours ne sont pas décomptés.',
            'إذا نفد المنتج يتوقف الإبراز ولا تُحسب أيامك.',
            'If the product sells out, it pauses and your days are not counted.',
          ])}
        </Text>
      </Card>
    </Section>
  );
}

/** One promotion: where, when, what it brought, and what can be done with it. */
function AdCard({ ad, onDone }: { readonly ad: AdPromotion; readonly onDone: () => void }) {
  const { locale } = useI18n();
  const session = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const paused = ad.status === 'ACTIVE' && ad.pausedAt !== null;
  const waiting = ad.status === 'REQUESTED' || ad.status === 'SCHEDULED';
  const over = ad.status === 'ENDED' || ad.status === 'REJECTED' || ad.status === 'CANCELLED';
  const hidden = ad.status === 'ACTIVE' || ad.status === 'SCHEDULED' ? ad.notShownReason : null;
  const when =
    waiting && ad.startsOn
      ? `${say(locale, ['Début le', 'يبدأ', 'Starts'])} ${dayText(ad.startsOn, locale)}`
      : ad.startsAt && ad.endsAt
        ? `${formatDate(ad.startsAt, locale)} → ${formatDate(ad.endsAt, locale)}`
        : say(locale, [`${ad.days} jours`, `${ad.days} يوم`, `${ad.days} days`]);

  async function act(action: string, body: unknown = {}) {
    setBusy(action);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/billing/promotions/${ad.promotionId}/${action}`, {
        body,
      });
      onDone();
    } catch (error) {
      setFailure(refusal(error, locale));
    } finally {
      setBusy(null);
    }
  }
  const results: readonly (readonly [Words, string])[] = [
    [['Vues', 'مشاهدات', 'Views'], String(ad.views)],
    [['Clics', 'نقرات', 'Clicks'], String(ad.clicks)],
    [['Commandes', 'طلبات', 'Orders'], String(ad.orders)],
    [['Ventes', 'مبيعات', 'Sales'], formatMoney(ad.salesMinor, locale)],
  ];
  return (
    <Card>
      <View style={styles.head}>
        <Text style={[styles.kind, styles.grow]}>
          {say(locale, AD_NAMES[ad.kind])}
          {ad.packId ? ` · ${say(locale, ['Pack', 'باقة', 'Pack'])}` : ''}
        </Text>
        <Badge
          label={
            paused
              ? say(locale, ['En pause', 'متوقف', 'Paused'])
              : say(locale, STATES[ad.status].words)
          }
          tone={paused ? 'wait' : STATES[ad.status].tone}
        />
      </View>
      <Text style={text.heading} numberOfLines={2}>
        {ad.productTitle ?? say(locale, ['Ma boutique', 'متجري', 'My shop'])}
      </Text>
      <Text style={text.muted}>
        {when} ·{' '}
        {ad.priceMinor === 0
          ? say(locale, ['offerte', 'مجانية', 'free'])
          : formatMoney(ad.priceMinor, locale)}
      </Text>
      {ad.reason ? <Text style={text.muted}>{ad.reason}</Text> : null}
      {!waiting ? (
        <View style={styles.results}>
          {results.map(([name, value]) => (
            <View key={name[0]} style={styles.result}>
              <Text style={styles.resultValue}>{value}</Text>
              <Text style={styles.hint}>{say(locale, name)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {hidden ? (
        <Notice>
          {say(locale, HIDDEN[hidden])}
          {paused
            ? ` ${say(locale, ['Vos jours sont en pause.', 'أيامك متوقفة.', 'Your days are paused.'])}`
            : ''}
        </Notice>
      ) : null}
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      {!over ? (
        <Button
          label={
            ad.autoRenew
              ? say(locale, ['Arrêter le renouvellement', 'إيقاف التجديد', 'Stop renewing'])
              : say(locale, ['Renouveler automatiquement', 'تجديد تلقائي', 'Renew automatically'])
          }
          variant="secondary"
          busy={busy === 'auto-renew'}
          disabled={busy !== null}
          onPress={() => void act('auto-renew', { on: !ad.autoRenew })}
        />
      ) : null}
      {waiting ? (
        <Button
          label={say(locale, ['Annuler', 'إلغاء', 'Cancel'])}
          variant="secondary"
          busy={busy === 'cancel'}
          disabled={busy !== null}
          onPress={() => void act('cancel')}
        />
      ) : null}
      {over ? (
        <Button
          label={say(locale, ['Renouveler', 'تجديد', 'Renew'])}
          variant="secondary"
          busy={busy === 'renew'}
          disabled={busy !== null}
          onPress={() => void act('renew')}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  places: { gap: 8 },
  place: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 2,
  },
  placeOn: { borderColor: colors.primary, backgroundColor: '#f5f8ff' },
  placeName: { fontSize: 15, lineHeight: 21, fontWeight: '800', color: colors.ink },
  price: { fontSize: 14, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 13, lineHeight: 19, color: colors.muted },
  full: { fontSize: 13, fontWeight: '700', color: colors.danger },
  grow: { flex: 1, gap: 2 },
  total: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 },
  totalPrice: { fontSize: 19, fontWeight: '800', color: colors.ink },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kind: { fontSize: 13, fontWeight: '700', color: colors.primary },
  results: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  result: {
    flexGrow: 1,
    flexBasis: '45%',
    padding: 10,
    borderRadius: radius,
    backgroundColor: colors.surface,
  },
  resultValue: { fontSize: 16, fontWeight: '800', color: colors.ink },
});
