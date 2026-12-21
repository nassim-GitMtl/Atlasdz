import { router } from 'expo-router';
import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';

import { Text } from '@/components/text';
import { Button, Field, LoadState, Notice, Screen, Segmented, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { SellerLegal } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type Kind = SellerLegal['registerKind'];
const EMPTY = {
  legalName: '',
  registerNumber: '',
  taxId: '',
  address: '',
  phone: '',
  email: '',
};

/**
 * « Informations légales » (owner, 2026-12-11: everything in the app too): register, NIF,
 * address and contacts shown to buyers, as on the Espace vendeur website.
 */
export default function SellerLegalScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const account = useRequest('seller-legal', () =>
    session.request<{ legal: SellerLegal | null }>('/api/v1/seller/account'),
  );
  const [form, setForm] = useState(EMPTY);
  const [kind, setKind] = useState<Kind>('COMMERCE');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const current = account.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (current && !loaded) {
    setLoaded(true);
    if (current.legal) {
      const { registerKind, ...rest } = current.legal;
      setForm(rest);
      setKind(registerKind);
    }
  }
  const set = (key: keyof typeof EMPTY) => (value: string) => {
    setSaved(false);
    setForm((now) => ({ ...now, [key]: value }));
  };
  const valid =
    form.legalName.trim().length >= 2 &&
    form.registerNumber.trim().length >= 3 &&
    /^[0-9]{15,20}$/.test(form.taxId.trim()) &&
    form.address.trim().length >= 5 &&
    /^\+?[0-9]{9,15}$/.test(form.phone.replace(/\s/g, '')) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());

  const saveState = useSaved({ form, kind }, loaded);

  async function save() {
    setBusy(true);
    setFailure(null);
    const sent = saveState.values;
    try {
      await session.request('/api/v1/seller/account/legal', {
        body: {
          legalName: form.legalName.trim(),
          registerKind: kind,
          registerNumber: form.registerNumber.trim(),
          taxId: form.taxId.trim(),
          address: form.address.trim(),
          phone: form.phone.replace(/\s/g, ''),
          email: form.email.trim(),
        },
      });
      setSaved(true);
      saveState.markSaved(sent);
      await account.reload();
      router.back();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={text.muted}>
        {words(
          'Obligatoires (loi 18-05) et affichées aux clients sur votre boutique.',
          'إلزامية (القانون 18-05) وتظهر للزبائن في متجرك.',
          'Required (law 18-05) and shown to customers on your shop.',
        )}
      </Text>
      <LoadState
        loading={account.loading && !current}
        error={current ? undefined : account.error}
        onRetry={() => void account.reload()}
      />
      <Field
        label={words('Nom ou raison sociale', 'الاسم أو التسمية التجارية', 'Name or company name')}
        value={form.legalName}
        onChangeText={set('legalName')}
        maxLength={160}
      />
      <Text style={text.heading}>
        {words('Type d’immatriculation', 'نوع القيد', 'Registration type')}
      </Text>
      <Segmented<Kind>
        options={[
          ['COMMERCE', words('Commerce', 'تجاري', 'Commerce')],
          ['ARTISAN', words('Artisan', 'حرفي', 'Artisan')],
          ['AUTO_ENTREPRENEUR', words('Auto-entr.', 'مقاول ذاتي', 'Self-empl.')],
        ]}
        value={kind}
        onChange={(value) => {
          setSaved(false);
          setKind(value);
        }}
      />
      <Field
        label={words('Numéro d’immatriculation', 'رقم القيد', 'Registration number')}
        value={form.registerNumber}
        onChangeText={set('registerNumber')}
        autoCapitalize="characters"
        maxLength={40}
      />
      <Field
        label={words(
          'NIF (15 à 20 chiffres)',
          'رقم التعريف الجبائي (15 إلى 20 رقمًا)',
          'Tax ID (15 to 20 digits)',
        )}
        value={form.taxId}
        onChangeText={set('taxId')}
        keyboardType="number-pad"
        maxLength={20}
      />
      <Field
        label={words('Adresse physique', 'العنوان', 'Address')}
        value={form.address}
        onChangeText={set('address')}
        maxLength={240}
      />
      <Field
        label={words('Téléphone', 'الهاتف', 'Phone')}
        value={form.phone}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
        maxLength={20}
      />
      <Field
        label={words('E-mail de contact', 'البريد الإلكتروني للتواصل', 'Contact email')}
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        maxLength={254}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {saved ? (
        <Notice tone="success">
          {words('Informations enregistrées.', 'تم حفظ المعلومات.', 'Details saved.')}
        </Notice>
      ) : null}
      <Button
        label={words('Enregistrer', 'حفظ', 'Save')}
        busy={busy}
        saved={saveState.saved && !!current?.legal}
        disabled={!valid}
        onPress={() => void save()}
      />
    </Screen>
  );
}
