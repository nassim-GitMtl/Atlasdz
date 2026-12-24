import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { DayField } from '@/components/day-field';
import { Text } from '@/components/text';

import { Button, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { addDays, daysBetween } from '@/lib/calendar';
import { formatDate, formatMoney } from '@/lib/format';
import { say } from '@/lib/notification-copy';
import { planPromotion, PROMO_DAYS, PROMO_PERCENTS, promoWindow } from '@/lib/promotion';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import type { SellerOffer } from '@/lib/types';

type Reason = 'tooSmall' | 'packsOnly' | 'conflict' | 'unavailable';

/**
 * « Promo sur n produits » (approved canvas HRvYYzU9, AppSheet): one cut and one duration for
 * every chosen offer, from each offer's own price; stock, delivery time and pre-order are sent
 * back unchanged, as the Seller Center does.
 */
export function PromoSheet({
  offers,
  names,
  onClose,
  onDone,
}: {
  readonly offers: readonly SellerOffer[];
  readonly names: (offer: SellerOffer) => string;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const [percent, setPercent] = useState<number>(20);
  const [days, setDays] = useState<number>(7);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ done: number; failed: Map<string, Reason> } | null>(null);
  const plans = offers.map((offer) => ({ offer, plan: planPromotion(offer, percent, days) }));
  const skipped = plans.filter((row) => typeof row.plan === 'string');
  const { start, end } = promoWindow(new Date(), days);

  const reasonText = (reason: Reason) =>
    reason === 'tooSmall'
      ? words(
          'Remise trop faible : 5 % sous le prix de référence au moins',
          'تخفيض ضعيف: 5 % تحت السعر المرجعي على الأقل',
          'Cut too small: at least 5 % under the reference price',
        )
      : reason === 'packsOnly'
        ? words('Vendu en lots seulement', 'يباع بالعبوات فقط', 'Sold in packs only')
        : reason === 'conflict'
          ? words(
              'Modifié entre-temps, réessayez',
              'تغيّر للتو، أعد المحاولة',
              'Changed meanwhile, retry',
            )
          : words('Non enregistré, réessayez', 'لم يُحفظ، أعد المحاولة', 'Not saved, retry');

  async function launch() {
    setBusy(true);
    const failed = new Map<string, Reason>();
    let done = 0;
    for (const { offer, plan } of plans) {
      if (typeof plan === 'string') {
        failed.set(offer.id, plan);
        continue;
      }
      try {
        const current = await session.request<SellerOffer>(`/api/v1/seller/offers/${offer.id}`);
        if (current.rowVersion !== offer.rowVersion) {
          failed.set(offer.id, 'conflict');
          continue;
        }
        const again = planPromotion(current, percent, days);
        if (typeof again === 'string') {
          failed.set(offer.id, again);
          continue;
        }
        await session.request<SellerOffer>(`/api/v1/seller/offers/${offer.id}`, {
          body: {
            priceMinor: current.priceMinor,
            availableQuantity: current.availableQuantity,
            handlingDays: current.handlingDays,
            preorder: current.preorder ?? null,
            promotion: again,
            expectedVersion: current.rowVersion,
          },
        });
        done += 1;
      } catch (error) {
        failed.set(offer.id, errorCode(error).includes('CONFLICT') ? 'conflict' : 'unavailable');
      }
    }
    setResult({ done, failed });
    setBusy(false);
    if (done > 0) onDone();
  }

  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      disabled={busy || result !== null}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} accessibilityLabel="Fermer" onPress={onClose} />
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={text.title}>
            {words(
              offers.length === 1 ? 'Promo sur 1 produit' : 'Promo sur {n} produits',
              offers.length === 1 ? 'تخفيض على منتج واحد' : 'تخفيض على {n} منتجات',
              offers.length === 1 ? 'Promotion on 1 product' : 'Promotion on {n} products',
            ).replace('{n}', String(offers.length))}
          </Text>
          <Text style={styles.small}>{words('Remise', 'التخفيض', 'Discount')}</Text>
          <View style={styles.chips}>
            {PROMO_PERCENTS.map((n) => chip(n === percent, `−${n} %`, () => setPercent(n)))}
          </View>
          <Text style={styles.small}>{words('Durée', 'المدة', 'Length')}</Text>
          <View style={styles.chips}>
            {PROMO_DAYS.map((n) =>
              chip(
                n === days,
                n === 7
                  ? words('1 semaine', 'أسبوع', '1 week')
                  : n === 14
                    ? words('2 semaines', 'أسبوعان', '2 weeks')
                    : n === 30
                      ? words('1 mois', 'شهر', '1 month')
                      : words(`${n} jours`, `${n} أيام`, `${n} days`),
                () => setDays(n),
              ),
            )}
          </View>
          {result ? null : (
            <DayField
              label={words('Dernier jour', 'اليوم الأخير', 'Last day')}
              value={end}
              min={start}
              max={addDays(start, 89)}
              onChange={(day) => setDays(daysBetween(start, day))}
            />
          )}
          {plans.map(({ offer, plan }) => {
            const failure = result?.failed.get(offer.id);
            return (
              <View key={offer.id} style={styles.line}>
                <Text style={[text.body, styles.grow]} numberOfLines={2}>
                  {names(offer)}
                </Text>
                {typeof plan === 'string' || failure ? (
                  <Text style={styles.reason}>{reasonText(failure ?? (plan as Reason))}</Text>
                ) : (
                  <View style={styles.prices}>
                    <Text style={styles.was}>{formatMoney(offer.priceMinor, locale)}</Text>
                    <Text style={styles.now}>{formatMoney(plan.priceMinor, locale)}</Text>
                  </View>
                )}
              </View>
            );
          })}
          {skipped.length > 0 && !result ? (
            <View style={styles.warn}>
              <Text style={text.body}>
                {words(
                  '{n} produit(s) ne prendront pas cette promo : la raison est indiquée à côté. Les autres la prendront.',
                  '{n} منتج(ات) لن تأخذ هذا التخفيض: السبب مكتوب بجانبها. الباقي سيأخذه.',
                  '{n} product(s) will not take this promotion: the reason is shown next to them. The others will.',
                ).replace('{n}', String(skipped.length))}
              </Text>
            </View>
          ) : null}
          {result ? (
            <Notice tone={result.done > 0 ? 'success' : 'error'}>
              {words(
                'Promo lancée sur {n} produit(s).',
                'أُطلق التخفيض على {n} منتج(ات).',
                'Promotion started on {n} product(s).',
              ).replace('{n}', String(result.done))}
            </Notice>
          ) : null}
          {result ? (
            <Button
              label={words('Fermer', 'إغلاق', 'Close')}
              variant="secondary"
              onPress={onClose}
            />
          ) : (
            <>
              <Button
                label={words('Lancer jusqu’au {d}', 'إطلاق حتى {d}', 'Start until {d}').replace(
                  '{d}',
                  formatDate(`${end}T23:59:59+01:00`, locale),
                )}
                variant="danger"
                busy={busy}
                disabled={skipped.length === plans.length}
                onPress={() => void launch()}
              />
              <Button
                label={words('Annuler', 'إلغاء', 'Cancel')}
                variant="secondary"
                onPress={onClose}
              />
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(14,23,48,0.45)' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  body: { padding: 20, gap: 12, paddingBottom: 36 },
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
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  chipTextOn: { color: '#ffffff' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  grow: { flex: 1 },
  prices: { alignItems: 'flex-end' },
  was: { fontSize: 13, color: colors.muted, textDecorationLine: 'line-through' },
  now: { fontSize: 15, fontWeight: '800', color: '#b00d33' },
  reason: { flex: 1, fontSize: 13, color: colors.warning, fontWeight: '700', textAlign: 'right' },
  warn: { backgroundColor: '#fff7e0', borderRadius: 12, padding: 12 },
});
