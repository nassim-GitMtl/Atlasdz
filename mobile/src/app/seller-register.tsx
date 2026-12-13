import { useState } from 'react';
import { shopPhone } from '@/lib/whatsapp';
import { Text } from '@/components/text';

import { MfaStep } from '@/components/mfa-step';
import { Button, Field, Notice, Screen, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession, type SignInStep } from '@/lib/session';
import { afterSignIn } from '@/lib/navigation';
import { errorMessage } from '@/lib/strings';

/**
 * Opens a shop in one minute (owner, 2026-12-11): shop name, e-mail and password. The shop's
 * presentation and legal details are filled in next, from the set-up steps, before approval.
 */
export default function SellerRegisterScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const [form, setForm] = useState({ storeName: '', phone: '', email: '', password: '' });
  const [step, setStep] = useState<SignInStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  async function register() {
    setBusy(true);
    setFailure(null);
    try {
      const next = await session.registerSeller({
        email: form.email.trim(),
        password: form.password,
        storeName: form.storeName.trim(),
        phone: form.phone.trim(),
      });
      if (next.step === 'done') afterSignIn('seller');
      else setStep(next);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  async function verify(code: string) {
    setBusy(true);
    setFailure(null);
    try {
      const next = await session.signIn(form.email.trim(), form.password, code);
      if (next.step === 'done') afterSignIn('seller');
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  if (step && step.step !== 'done') {
    return (
      <Screen>
        <MfaStep step={step} busy={busy} failure={failure} onSubmit={(code) => void verify(code)} />
      </Screen>
    );
  }

  const complete =
    form.storeName.trim().length >= 2 &&
    shopPhone(form.phone) !== null &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) &&
    form.password.length >= 6;
  return (
    <Screen>
      <Text style={text.body}>{t.register.intro}</Text>
      <Field
        label={t.register.store}
        value={form.storeName}
        onChangeText={set('storeName')}
        maxLength={160}
      />
      <Field
        label={
          locale === 'ar'
            ? 'هاتف المتجر'
            : locale === 'en'
              ? 'Shop phone'
              : 'Téléphone de la boutique'
        }
        value={form.phone}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
        placeholder="0555 12 34 56"
        maxLength={20}
      />
      <Field
        label={t.login.email}
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Field
        label={t.login.password}
        hint={t.login.passwordHint}
        value={form.password}
        onChangeText={set('password')}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
      />
      <Text style={text.muted}>
        {locale === 'ar'
          ? 'يُملأ تقديم المتجر والمعلومات القانونية لاحقًا في «البداية».'
          : locale === 'en'
            ? 'The shop presentation and legal details are filled in next, in « Getting started ».'
            : 'La présentation de la boutique et les informations légales se remplissent ensuite, dans « Démarrage ».'}
      </Text>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={t.register.submit}
        busy={busy}
        disabled={!complete}
        why={
          form.storeName.trim().length < 2
            ? locale === 'ar'
              ? 'ينقص اسم المتجر.'
              : locale === 'en'
                ? 'The shop name is missing.'
                : 'Il manque le nom de la boutique.'
            : shopPhone(form.phone) === null
              ? locale === 'ar'
                ? 'أدخل هاتف المتجر (مثل 0555 12 34 56).'
                : locale === 'en'
                  ? 'Enter the shop phone (e.g. 0555 12 34 56).'
                  : 'Saisissez le téléphone de la boutique (ex. 0555 12 34 56).'
              : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
                ? locale === 'ar'
                  ? 'أدخل بريدًا إلكترونيًا صحيحًا.'
                  : locale === 'en'
                    ? 'Enter a valid email.'
                    : 'Saisissez un e-mail valide.'
                : locale === 'ar'
                  ? 'كلمة المرور: 6 أحرف على الأقل.'
                  : locale === 'en'
                    ? 'Password: at least 6 characters.'
                    : 'Mot de passe : 6 caractères au moins.'
        }
        onPress={() => void register()}
      />
    </Screen>
  );
}
