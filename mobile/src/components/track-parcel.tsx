import { Linking, Share } from 'react-native';

import { Text } from '@/components/text';
import { Button, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { trackingLink } from '@/lib/tracking-link';

/** « Suivre mon colis » (owner, 2026-12-24): the carrier's own site, when it has one. */
export function TrackParcel({
  orderId,
  shipment,
  customer = false,
}: {
  readonly orderId: string;
  readonly shipment: { readonly carrier: string; readonly trackingReference: string };
  /** The customer's own parcel, else the shop's view of it. */
  readonly customer?: boolean;
}) {
  const { locale } = useI18n();
  const link = trackingLink(shipment.carrier, shipment.trackingReference, orderId);
  if (!link) return null;
  return (
    <>
      <Button
        label={
          customer
            ? say(locale, ['Suivre mon colis', 'تتبع طردي', 'Track my parcel'])
            : say(locale, ['Suivre le colis', 'تتبع الطرد', 'Track the parcel'])
        }
        variant={customer ? 'primary' : 'secondary'}
        onPress={() => void Linking.openURL(link.url).catch(() => undefined)}
      />
      {!link.direct ? (
        <>
          {/* The phone's share sheet has « Copier »; the app has no clipboard module. */}
          <Button
            label={say(locale, ['Copier le numéro', 'نسخ الرقم', 'Copy number'])}
            variant="secondary"
            onPress={() =>
              void Share.share({ message: shipment.trackingReference }).catch(() => undefined)
            }
          />
          <Text style={text.muted}>
            {say(locale, [
              'Copiez le numéro et collez-le sur le site du transporteur.',
              'انسخ الرقم وألصقه في موقع شركة التوصيل.',
              'Copy the number and paste it on the carrier’s website.',
            ])}
          </Text>
        </>
      ) : null}
    </>
  );
}
