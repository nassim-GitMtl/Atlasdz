import { Linking } from 'react-native';

import { Button } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

/**
 * « Écrire sur WhatsApp »: opens the shop's own WhatsApp (owner, 2026-12-11), with a first line
 * the customer can edit before sending. Nothing is sent by Atlas DZ.
 */
/** Off for now (owner, 2026-12-20): clients write to shops in Atlas DZ's own messages. */
const CLIENT_WHATSAPP: boolean = false;

export function ShopWhatsapp({
  number,
  message,
}: {
  readonly number: string | null | undefined;
  readonly message?: string;
}) {
  const { locale } = useI18n();
  if (!CLIENT_WHATSAPP || !number || !/^213[5-7][0-9]{8}$/.test(number)) return null;
  const url = `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
  return (
    <Button
      label={
        locale === 'ar'
          ? 'راسلنا عبر واتساب'
          : locale === 'en'
            ? 'Write on WhatsApp'
            : 'Écrire sur WhatsApp'
      }
      variant="secondary"
      onPress={() => void Linking.openURL(url)}
    />
  );
}
