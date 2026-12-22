import { useState } from 'react';
import { Linking } from 'react-native';
import { Text } from '@/components/text';
import { Button, Card, Checkbox, Field, ListRow, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars } from '@/lib/collections';
import { SELLER_CENTER_URL } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { customerDesk, oneTapYalidine } from '@/lib/shop-order';
import type { SellerDeliveryRate, SellerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { useSaved } from '@/lib/use-saved';

/** The two prices every switched-on wilaya shares, if they all share them. */
function sharedPrices(rates: readonly SellerDeliveryRate[]) {
  const on = rates.filter((r) => r.destination.kind === 'WILAYA' && r.enabled);
  const first = on[0];
  return first &&
    on.every(
      (r) =>
        r.shippingFeeMinor === first.shippingFeeMinor &&
        r.stopDeskFeeMinor === first.stopDeskFeeMinor,
    )
    ? first
    : undefined;
}

/**
 * « Même prix partout » (livraison simple, approved mockup 2026-12-22): one home price and one
 * office price for every wilaya. Wilayas switched off stay off; commune prices are kept.
 */
export function SamePriceCard({
  rates,
  onSaved,
}: {
  readonly rates: readonly SellerDeliveryRate[];
  readonly onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const shared = sharedPrices(rates);
  const [on, setOn] = useState(shared !== undefined);
  const [home, setHome] = useState(shared ? dinarsText(shared.shippingFeeMinor) : '');
  const [desk, setDesk] = useState(
    shared?.stopDeskFeeMinor !== undefined ? dinarsText(shared.stopDeskFeeMinor) : '',
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const homeMinor = parseDinars(home);
  const deskMinor = desk.trim() === '' ? null : parseDinars(desk);
  const saveState = useSaved({ home, desk }, shared !== undefined);
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);

  async function save() {
    if (homeMinor === null || (desk.trim() !== '' && deskMinor === null)) return;
    setBusy(true);
    setFailure(null);
    const sent = saveState.values;
    try {
      await session.request('/api/v1/seller/delivery/all', {
        body: { homeFeeMinor: homeMinor, deskFeeMinor: deskMinor },
      });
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
      <Checkbox
        checked={on}
        label={words('Même prix partout', 'نفس السعر في كل مكان', 'Same price everywhere')}
        onToggle={() => setOn(!on)}
      />
      {on ? (
        <>
          <Text style={text.muted}>
            {words(
              'Pour toutes les wilayas. Les wilayas pas encore réglées sont activées, celles que vous avez désactivées restent éteintes ; vos prix par commune sont gardés.',
              'لكل الولايات. تُفعَّل الولايات غير المضبوطة بعد، وتبقى التي عطّلتها معطّلة، وتُحفظ أسعارك حسب البلدية.',
              'For every wilaya. Wilayas not set yet are switched on, those you switched off stay off; your commune prices are kept.',
            )}
          </Text>
          <Field
            label={words('À domicile (DA)', 'إلى المنزل (دج)', 'Home (DA)')}
            value={home}
            onChangeText={setHome}
            keyboardType="decimal-pad"
            error={home !== '' && homeMinor === null}
          />
          <Field
            label={words('Au bureau (DA)', 'في المكتب (دج)', 'Office (DA)')}
            hint={words('Vide : pas de bureau', 'فارغ: بدون مكتب', 'Empty: no office')}
            value={desk}
            onChangeText={setDesk}
            keyboardType="decimal-pad"
            error={desk.trim() !== '' && deskMinor === null}
          />
          {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
          <Button
            label={words(
              'Appliquer à toutes les wilayas',
              'تطبيق على كل الولايات',
              'Apply to every wilaya',
            )}
            busy={busy}
            saved={saveState.saved}
            disabled={homeMinor === null || (desk.trim() !== '' && deskMinor === null)}
            onPress={() => void save()}
          />
        </>
      ) : null}
    </Card>
  );
}

type CourierRow = { provider: 'yalidine' | 'ecotrack'; host: string | null };
const courierName = (row: CourierRow) =>
  row.provider === 'yalidine'
    ? 'Yalidine'
    : row.host === 'anderson.ecotrack.dz'
      ? 'Anderson'
      : `EcoTrack${row.host ? ` (${row.host.split('.')[0]?.toUpperCase()})` : ''}`;

/**
 * The shop's connected couriers. Keys are typed on vendeur.atlasdz.shop (no connection screen in
 * the app yet), so this card links there.
 */
export function CourierCard() {
  const { locale } = useI18n();
  const session = useSession();
  const couriers = useRequest('seller-couriers', () =>
    session.request<{ items: CourierRow[] }>('/api/v1/seller/couriers'),
  );
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const items = couriers.data?.items ?? [];
  return (
    <Card>
      <Text style={text.heading}>{words('Transporteur', 'شركة التوصيل', 'Courier')}</Text>
      {items.length > 0 ? (
        items.map((row) => (
          <Text key={`${row.provider}-${row.host ?? ''}`} style={text.body}>
            {`✓ ${courierName(row)} — ${words('connecté', 'مربوط', 'connected')}`}
          </Text>
        ))
      ) : couriers.data ? (
        <Text style={text.muted}>
          {words(
            'Aucun transporteur relié : le client voit « le vendeur indique le bureau ».',
            'لا توجد شركة توصيل مربوطة: يرى الزبون «يُعلمك البائع بالمكتب».',
            'No courier connected: customers see “the seller tells you the office”.',
          )}
        </Text>
      ) : null}
      {SELLER_CENTER_URL ? (
        <ListRow
          icon="open-outline"
          label={words(
            'Connecter sur vendeur.atlasdz.shop',
            'الربط على vendeur.atlasdz.shop',
            'Connect on vendeur.atlasdz.shop',
          )}
          onPress={() => void Linking.openURL(`${SELLER_CENTER_URL}/delivery`)}
        />
      ) : null}
    </Card>
  );
}

/**
 * « Expédier avec Yalidine »: one tap creates the parcel to the office the customer picked
 * (the API sends it there when no office is named).
 */
export function YalidineShipCard({
  order,
  onCreated,
}: {
  readonly order: SellerOrder;
  readonly onCreated: (tracking: string) => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const path = `/api/v1/seller/orders/${encodeURIComponent(order.id)}/parcel`;
  const state = useRequest(`yalidine-ship:${order.id}`, () =>
    Promise.all([
      session.request<{ items: CourierRow[] }>('/api/v1/seller/couriers'),
      session.request<{ parcel: unknown }>(path).then((data) => data.parcel !== null),
    ]),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const desk = customerDesk(order.snapshot);
  const providers = state.data?.[0].items.map((row) => row.provider) ?? [];
  if (!state.data || !desk || !oneTapYalidine(order, providers, state.data[1])) return null;
  async function ship() {
    setBusy(true);
    setFailure(null);
    try {
      const parcel = await session.request<{ tracking: string }>(path, {
        body: { provider: 'yalidine' },
      });
      onCreated(parcel.tracking);
      await state.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Text style={text.muted}>
        {words(
          'Bureau choisi par le client',
          'المكتب الذي اختاره الزبون',
          'Office the customer picked',
        )}
      </Text>
      <Text style={text.heading}>{desk.name}</Text>
      {desk.address ? <Text style={text.body}>{desk.address}</Text> : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={words('Expédier avec Yalidine', 'الإرسال مع Yalidine', 'Ship with Yalidine')}
        busy={busy}
        onPress={() => void ship()}
      />
    </Card>
  );
}
