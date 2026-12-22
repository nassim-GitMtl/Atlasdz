import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';

import { router } from 'expo-router';
import {
  Button,
  Card,
  Field,
  ListRow,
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
import { shopPhone, shopPhoneLocal } from '@/lib/whatsapp';

type Phones = { phone1: string | null; phone2: string | null };

/**
 * « Téléphones de la boutique » (owner, 2026-12-12): one required, a second optional. The Atlas
 * DZ team and the shop's clients (on their own orders) call these numbers.
 */
export default function SellerPhonesScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const account = useRequest('seller-phones', () =>
    session.request<{ phones?: Phones }>('/api/v1/seller/account'),
  );
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const current = account.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (current && !loaded) {
    setLoaded(true);
    if (current.phones?.phone1) setFirst(shopPhoneLocal(current.phones.phone1));
    if (current.phones?.phone2) setSecond(shopPhoneLocal(current.phones.phone2));
  }
  const phone1 = shopPhone(first);
  const phone2 = second.trim() ? shopPhone(second) : null;
  const valid = phone1 !== null && (!second.trim() || phone2 !== null);
  const form = useSaved({ first, second }, loaded);

  async function save() {
    setBusy(true);
    setFailure(null);
    setSaved(false);
    const sent = form.values;
    try {
      await session.request('/api/v1/seller/account/phones', { body: { phone1, phone2 } });
      setSaved(true);
      form.markSaved(sent);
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
            saved={form.saved && first.trim() !== ''}
            disabled={!valid}
            why={words(
              'Numéro algérien attendu (mobile 05/06/07 ou fixe), par exemple 0555 12 34 56.',
              'يجب إدخال رقم جزائري (جوال 05/06/07 أو ثابت)، مثل 0555 12 34 56.',
              'An Algerian number is expected (mobile 05/06/07 or landline), e.g. 0555 12 34 56.',
            )}
            onPress={() => void save()}
          />
        </SaveBar>
      }
    >
      <ScreenHeader
        subtitle={words(
          'L’équipe Atlas DZ vous appelle à ce numéro, et vos clients le voient sur leurs commandes chez vous (jamais sur la page publique).',
          'يتصل بك فريق Atlas DZ على هذا الرقم، ويراه زبائنك في طلباتهم لديك (وليس في الصفحة العامة).',
          'The Atlas DZ team calls you on this number, and your customers see it on their orders with you (never on the public page).',
        )}
      />
      <LoadState
        loading={account.loading && !current}
        error={current ? undefined : account.error}
        onRetry={() => void account.reload()}
      />
      <Card>
        <Field
          label={words('Téléphone 1 (obligatoire)', 'الهاتف 1 (إلزامي)', 'Phone 1 (required)')}
          value={first}
          onChangeText={(value) => {
            setSaved(false);
            setFirst(value);
          }}
          keyboardType="phone-pad"
          placeholder="0555 12 34 56"
          maxLength={20}
        />
        <Field
          label={words('Téléphone 2 (facultatif)', 'الهاتف 2 (اختياري)', 'Phone 2 (optional)')}
          value={second}
          onChangeText={(value) => {
            setSaved(false);
            setSecond(value);
          }}
          keyboardType="phone-pad"
          placeholder="021 23 45 67"
          maxLength={20}
        />
      </Card>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {saved ? (
        <Notice tone="success">
          {words('Numéros enregistrés.', 'تم حفظ الأرقام.', 'Numbers saved.')}
        </Notice>
      ) : null}
      {/* WhatsApp lives next to the phones in the new Compte (redesign 2026-12-22). */}
      <Card>
        <ListRow
          icon="logo-whatsapp"
          label={words('WhatsApp de la boutique', 'واتساب المتجر', 'Shop WhatsApp')}
          onPress={() => router.push('/seller/whatsapp')}
        />
      </Card>
    </Screen>
  );
}
