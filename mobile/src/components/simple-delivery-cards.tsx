import { useState } from 'react';
import { Text } from '@/components/text';
import { Button, Card, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { customerDesk, oneTapYalidine } from '@/lib/shop-order';
import type { SellerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type CourierRow = { provider: 'yalidine' | 'ecotrack'; host: string | null };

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
