import { useState } from 'react';

import { Text } from '@/components/text';
import { Button, Card, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { fill, formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { importStep } from '@/lib/preorder';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { SellerOrder } from '@/lib/types';

/** An accepted pre-order still abroad: its next import step, instead of « Expédier ». */
export function ImportStep({
  order,
  onDone,
}: {
  readonly order: SellerOrder;
  readonly onDone: () => unknown;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const stage = importStep(order);
  if (!stage) return null;

  async function move() {
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/preorders/stage', {
        body: { sellerOrderIds: [order.id], stage },
      });
      await onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>
        {stage === 'BOUGHT'
          ? say(locale, ['Précommande : à acheter', 'طلب مسبق: للشراء', 'Pre-order: to buy'])
          : say(locale, [
              'Précommande : en route vers l’Algérie',
              'طلب مسبق: في الطريق إلى الجزائر',
              'Pre-order: on its way to Algeria',
            ])}
      </Text>
      <Text style={text.muted}>
        {say(locale, [
          'Vous pourrez l’expédier une fois le produit arrivé en Algérie. Le client est prévenu à chaque étape.',
          'يمكنك شحنه بعد وصول المنتج إلى الجزائر. يُعلَم الزبون في كل مرحلة.',
          'You can ship it once the product arrived in Algeria. The customer is told at each step.',
        ])}
      </Text>
      <Text style={text.muted}>
        {fill(t.seller.depositLine, {
          amount: formatMoney(order.preorderImport?.depositMinor ?? 0, locale),
        })}
      </Text>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        variant="strong"
        label={stage === 'BOUGHT' ? t.seller.markBought : t.seller.markArrived}
        busy={busy}
        onPress={() => void move()}
      />
    </Card>
  );
}
