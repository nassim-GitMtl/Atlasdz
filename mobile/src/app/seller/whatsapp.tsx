import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';

import {
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { useRequest } from '@/lib/use-request';
import { whatsappNumber } from '@/lib/whatsapp';

/** « 0555 12 34 56 » from 213555123456. */
const local = (number: string) =>
  `0${number.slice(3)}`.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');

/**
 * « WhatsApp de la boutique » (owner, 2026-12-11): customers see « Écrire sur WhatsApp » on the
 * shop, its products and their orders. Free, on the shop's own WhatsApp.
 */
export default function SellerWhatsappScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const account = useRequest('seller-whatsapp', () =>
    session.request<{ whatsapp?: string | null }>('/api/v1/seller/account'),
  );
  const [phone, setPhone] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const current = account.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (current && !loaded) {
    setLoaded(true);
    if (current.whatsapp) setPhone(local(current.whatsapp));
  }
  const number = whatsappNumber(phone);
  const form = useSaved({ phone }, loaded);

  async function save(value: string | null) {
    setBusy(true);
    setFailure(null);
    setSaved(false);
    const sent = form.values;
    try {
      await session.request('/api/v1/seller/account/whatsapp', { body: { phone: value } });
      if (value === null) setPhone('');
      setSaved(true);
      form.markSaved(value === null ? { phone: '' } : sent);
      await account.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <SaveBar>
          <Button
            label={words('Enregistrer', 'حفظ', 'Save')}
            busy={busy}
            saved={form.saved && phone.trim() !== ''}
            disabled={!number}
            onPress={() => void save(number)}
          />
        </SaveBar>
      }
    >
      <ScreenHeader
        subtitle={words(
          'Vos clients voient « Écrire sur WhatsApp » sur votre boutique, vos produits et leurs commandes. Gratuit, sur votre propre WhatsApp.',
          'يرى زبائنك زر «راسلنا عبر واتساب» في متجرك ومنتجاتك وطلباتهم. مجاني، على واتساب الخاص بك.',
          'Customers see “Write on WhatsApp” on your shop, products and their orders. Free, on your own WhatsApp.',
        )}
      />
      <LoadState
        loading={account.loading && !current}
        error={current ? undefined : account.error}
        onRetry={() => void account.reload()}
      />
      <Card>
        <Field
          label={words('Numéro WhatsApp', 'رقم واتساب', 'WhatsApp number')}
          value={phone}
          onChangeText={(value) => {
            setSaved(false);
            setPhone(value);
          }}
          keyboardType="phone-pad"
          placeholder="0555 12 34 56"
          maxLength={20}
        />
      </Card>
      {phone.trim() && !number ? (
        <Notice tone="error">
          {words(
            'Numéro mobile algérien attendu (05, 06 ou 07, 10 chiffres).',
            'يجب إدخال رقم جوال جزائري (05 أو 06 أو 07، 10 أرقام).',
            'An Algerian mobile number is expected (05, 06 or 07, 10 digits).',
          )}
        </Notice>
      ) : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {saved ? <Notice tone="success">{words('Enregistré.', 'تم الحفظ.', 'Saved.')}</Notice> : null}
      {current?.whatsapp ? (
        <Button
          label={words('Retirer le numéro', 'إزالة الرقم', 'Remove the number')}
          variant="secondary"
          disabled={busy}
          onPress={() => void save(null)}
        />
      ) : null}
    </Screen>
  );
}
