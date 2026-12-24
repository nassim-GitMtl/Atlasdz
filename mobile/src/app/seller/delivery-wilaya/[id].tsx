import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DaysField } from '@/components/day-field';
import { Text } from '@/components/text';
import {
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
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars } from '@/lib/collections';
import { formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { DeliveryDestination, SellerDeliveryRate } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { useSaved } from '@/lib/use-saved';

const TEST_GROUP = 'test';
type Collector = 'SELLER' | 'SELLER_COURIER';
type Mode = 'inherit' | 'custom' | 'off';

/** One wilaya from « Livraison »: on/off, its two prices, delay, who collects, commune prices. */
export default function DeliveryWilayaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const session = useSession();
  const destinations = useRequest('destinations', () =>
    session.request<{ items: DeliveryDestination[] }>('/api/v1/delivery/destinations'),
  );
  const rates = useRequest('seller-rates', () =>
    session.request<{ items: SellerDeliveryRate[] }>('/api/v1/seller/delivery'),
  );
  const test = id === TEST_GROUP;
  const items = destinations.data?.items ?? [];
  const wilaya = items.find((d) => d.wilaya?.id === id)?.wilaya;
  const title = test
    ? t.checkout.testPlaces
    : wilaya
      ? `${wilaya.code} — ${localized(wilaya.name, locale)}`
      : '';
  const communes = items
    .filter((d) => (test ? !d.wilaya && d.kind !== 'WILAYA' : d.wilaya?.id === id))
    .sort((a, b) => localized(a.name, locale).localeCompare(localized(b.name, locale), locale));
  const rateFor = (destinationId: string) =>
    rates.data?.items.find((rate) => rate.destination.id === destinationId);
  const base = test ? undefined : rateFor(id);
  const reload = () => void rates.reload();

  return (
    <Screen refreshing={rates.loading && !!rates.data} onRefresh={reload}>
      <Stack.Screen options={{ title: title || t.seller.delivery }} />
      <LoadState
        loading={(destinations.loading && !destinations.data) || (rates.loading && !rates.data)}
        error={destinations.error ?? rates.error}
        onRetry={() => {
          void destinations.reload();
          reload();
        }}
      />
      {destinations.data && rates.data ? (
        <>
          <ScreenHeader
            subtitle={say(locale, [
              'Le prix de toute la wilaya, puis des exceptions par commune si besoin.',
              'سعر كل الولاية، ثم استثناءات حسب البلدية عند الحاجة.',
              'The price for the whole wilaya, then commune exceptions if needed.',
            ])}
          />
          {!test ? (
            <WilayaRate
              key={`${id}-${base?.version ?? 0}`}
              wilayaId={id}
              base={base}
              onSaved={reload}
            />
          ) : null}
          <Section
            title={say(locale, [
              'Exceptions par commune (facultatif)',
              'استثناءات حسب البلدية (اختياري)',
              'Commune exceptions (optional)',
            ])}
          >
            <View style={styles.list}>
              {communes.map((commune) => {
                const rate = rateFor(commune.id);
                return (
                  <CommuneRate
                    key={`${commune.id}-${rate?.version ?? 0}`}
                    commune={commune}
                    rate={rate}
                    base={base}
                    canInherit={!test}
                    onSaved={reload}
                  />
                );
              })}
            </View>
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

/** Both empty: no stated time (null); a valid 1–30 range; anything else is invalid (undefined). */
function parseDays(min: string, max: string): { min: number; max: number } | null | undefined {
  if (min.trim() === '' && max.trim() === '') return null;
  const low = Number(min);
  const high = Number(max);
  if (!Number.isInteger(low) || !Number.isInteger(high)) return undefined;
  return low >= 1 && high <= 30 && high >= low ? { min: low, max: high } : undefined;
}

function WilayaRate({
  wilayaId,
  base,
  onSaved,
}: {
  readonly wilayaId: string;
  readonly base: SellerDeliveryRate | undefined;
  readonly onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [enabled, setEnabled] = useState(base?.enabled ?? true);
  const [fee, setFee] = useState(base ? dinarsText(base.shippingFeeMinor) : '');
  const [desk, setDesk] = useState(
    base?.stopDeskFeeMinor !== undefined ? dinarsText(base.stopDeskFeeMinor) : '',
  );
  const [collector, setCollector] = useState<Collector>(base?.codCollector ?? 'SELLER');
  const [minDays, setMinDays] = useState(base?.deliveryDays ? String(base.deliveryDays.min) : '');
  const [maxDays, setMaxDays] = useState(base?.deliveryDays ? String(base.deliveryDays.max) : '');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const feeMinor = parseDinars(fee);
  const deskMinor = desk.trim() === '' ? null : parseDinars(desk);
  const deskBad = desk.trim() !== '' && deskMinor === null;
  const days = parseDays(minDays, maxDays);
  const saveState = useSaved({ enabled, fee, desk, collector, minDays, maxDays }, !!base);
  const deskChanged = deskMinor !== (base?.stopDeskFeeMinor ?? null);

  async function save() {
    if (feeMinor === null || days === undefined || deskBad) return;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const sent = saveState.values;
    try {
      await session.request(`/api/v1/seller/delivery/${wilayaId}`, {
        body: {
          expectedVersion: base?.version ?? 0,
          enabled,
          shippingFeeMinor: feeMinor,
          codCollector: collector,
          deliveryDays: enabled ? days : null,
          ...(deskChanged ? { stopDeskFeeMinor: deskMinor } : {}),
        },
      });
      setNotice(t.delivery.saved);
      saveState.markSaved(sent);
      onSaved();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SwitchRow value={enabled} label={t.delivery.deliver} onToggle={() => setEnabled(!enabled)} />
      {enabled ? (
        <>
          <View style={styles.pair}>
            <View style={styles.grow}>
              <Field
                label={say(locale, ['À domicile (DA)', 'إلى المنزل (دج)', 'Home (DA)'])}
                value={fee}
                onChangeText={setFee}
                keyboardType="decimal-pad"
                error={fee !== '' && feeMinor === null}
              />
            </View>
            <View style={styles.grow}>
              <Field
                label={say(locale, ['Au bureau (DA)', 'في المكتب (دج)', 'Office (DA)'])}
                hint={say(locale, ['Vide : pas de bureau', 'فارغ: بدون مكتب', 'Empty: no office'])}
                value={desk}
                onChangeText={setDesk}
                keyboardType="decimal-pad"
                error={deskBad}
              />
            </View>
          </View>
          <Text style={styles.label}>{t.delivery.collector}</Text>
          <Segmented<Collector>
            options={[
              ['SELLER', t.delivery.SELLER],
              ['SELLER_COURIER', t.delivery.SELLER_COURIER],
            ]}
            value={collector}
            onChange={setCollector}
          />
          <View style={styles.pair}>
            <View style={styles.grow}>
              <DaysField
                label={t.delivery.daysMin}
                value={minDays}
                onChange={(value) => {
                  setMinDays(value);
                  // Both or neither, and never the wrong way round.
                  if (!value || !maxDays || Number(maxDays) < Number(value)) setMaxDays(value);
                }}
                min={1}
                max={30}
                optional
                error={days === undefined}
              />
            </View>
            <View style={styles.grow}>
              <DaysField
                label={t.delivery.daysMax}
                value={maxDays}
                onChange={(value) => {
                  setMaxDays(value);
                  if (!value || !minDays) setMinDays(value);
                }}
                min={Number(minDays) || 1}
                max={30}
                optional
                error={days === undefined}
              />
            </View>
          </View>
          <Text style={text.muted}>{t.delivery.daysHint}</Text>
        </>
      ) : null}
      {notice && saveState.saved ? <Notice tone="success">{notice}</Notice> : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={t.common.save}
        variant="strong"
        busy={busy}
        saved={saveState.saved}
        disabled={feeMinor === null || deskBad || (enabled && days === undefined)}
        onPress={() => void save()}
      />
    </Card>
  );
}

function CommuneRate({
  commune,
  rate,
  base,
  canInherit,
  onSaved,
}: {
  readonly commune: DeliveryDestination;
  readonly rate: SellerDeliveryRate | undefined;
  readonly base: SellerDeliveryRate | undefined;
  readonly canInherit: boolean;
  readonly onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const initial: Mode = !rate
    ? canInherit
      ? 'inherit'
      : 'off'
    : rate.useWilayaRate
      ? 'inherit'
      : rate.enabled
        ? 'custom'
        : 'off';
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(initial);
  const [fee, setFee] = useState(
    rate && !rate.useWilayaRate ? dinarsText(rate.shippingFeeMinor) : '',
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const feeMinor = parseDinars(fee);
  const saveState = useSaved({ mode, fee }, true);

  const summary =
    initial === 'inherit'
      ? base?.enabled
        ? `${t.delivery.inherit} · ${formatMoney(base.shippingFeeMinor, locale)}`
        : t.delivery.off
      : initial === 'custom' && rate
        ? `${t.delivery.custom} · ${formatMoney(rate.shippingFeeMinor, locale)}`
        : t.delivery.off;

  async function save() {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/delivery/${commune.id}`, {
        body: {
          expectedVersion: rate?.version ?? 0,
          enabled: mode !== 'off',
          shippingFeeMinor: mode === 'custom' ? (feeMinor ?? 0) : (base?.shippingFeeMinor ?? 0),
          codCollector: base?.codCollector ?? rate?.codCollector ?? 'SELLER',
          useWilayaRate: mode === 'inherit',
        },
      });
      saveState.markSaved({ mode, fee });
      setOpen(false);
      onSaved();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.commune}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.communeHeader}
      >
        <Text style={[text.body, styles.grow]}>{localized(commune.name, locale)}</Text>
        <Text style={[text.muted, initial === 'custom' && styles.custom]}>{summary}</Text>
      </Pressable>
      {open ? (
        <View style={styles.editor}>
          <Segmented<Mode>
            options={[
              ...(canInherit ? [['inherit', t.delivery.inherit] as const] : []),
              ['custom', t.delivery.custom],
              ['off', t.delivery.off],
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === 'custom' ? (
            <Field
              label={t.delivery.fee}
              value={fee}
              onChangeText={setFee}
              keyboardType="decimal-pad"
              error={fee !== '' && feeMinor === null}
            />
          ) : null}
          {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
          <Button
            label={t.common.save}
            busy={busy}
            saved={saveState.saved}
            disabled={mode === 'custom' && feeMinor === null}
            onPress={() => void save()}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pair: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  list: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  commune: { borderBottomWidth: 1, borderBottomColor: colors.page },
  communeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  custom: { color: colors.primary, fontWeight: '700' },
  editor: { padding: 14, paddingTop: 0, gap: 12 },
});
