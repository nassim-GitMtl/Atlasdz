import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Text } from '@/components/text';
import { Button, Checkbox, Field, Notice, Screen, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';

/**
 * « Finaliser mon compte » (owner, 2026-12-18): a client who ordered without an account chooses a
 * password and the e-mail and/or mobile to sign in with; every earlier order stays. Only this
 * signed-in guest can do it (no SMS check exists for the mobile).
 */
export default function FinishAccountScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const own = session.account?.email ?? '';
  const [email, setEmail] = useState(own.endsWith('.invalid') ? '' : own);
  // The mobile of an import request sent without an account (owner, 2026-12-23).
  const given = useLocalSearchParams<{ phone?: string }>().phone;
  const [phone, setPhone] = useState(typeof given === 'string' ? given : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function finish() {
    if (password !== confirm) return setFailure(t.changePassword.mismatch);
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/account/complete', {
        body: {
          password,
          acceptedTerms: true,
          ...(email.trim() ? { email: email.trim() } : {}),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
        },
      });
      await session.refreshAccount();
      setDone(true);
    } catch (error) {
      const code = errorCode(error);
      setFailure(
        code === 'ACCOUNT_CONFLICT'
          ? say(locale, [
              'Cet e-mail ou ce mobile appartient déjà à un autre compte.',
              'هذا البريد أو الهاتف مستعمل في حساب آخر.',
              'This email or mobile already belongs to another account.',
            ])
          : code === 'VALIDATION_FAILED'
            ? say(locale, [
                'Vérifiez l’e-mail ou le mobile (05, 06 ou 07), et un mot de passe de 8 caractères au moins.',
                'تحقق من البريد أو الهاتف (05 أو 06 أو 07)، وكلمة مرور من 8 أحرف على الأقل.',
                'Check the email or mobile (05, 06 or 07), and a password of at least 8 characters.',
              ])
            : errorMessage(t, code),
      );
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <Screen>
        <Notice tone="success">
          {say(locale, [
            'Votre compte est prêt : connectez-vous désormais avec votre e-mail ou votre mobile et ce mot de passe.',
            'حسابك جاهز: سجّل الدخول من الآن ببريدك أو هاتفك وكلمة المرور هذه.',
            'Your account is ready: sign in from now on with your email or mobile and this password.',
          ])}
        </Notice>
        <Button label={t.common.back} onPress={() => router.back()} />
      </Screen>
    );
  return (
    <Screen>
      <Text style={text.body}>
        {say(locale, [
          'Choisissez un mot de passe pour retrouver vos commandes et vos demandes depuis n’importe quel appareil, avec votre e-mail, votre mobile ou les deux.',
          'اختر كلمة مرور لتجد طلباتك من أي جهاز، ببريدك أو هاتفك أو كليهما.',
          'Choose a password to find your orders and requests from any device, with your email, your mobile or both.',
        ])}
      </Text>
      <Field
        label={say(locale, [
          'E-mail (facultatif)',
          'البريد الإلكتروني (اختياري)',
          'Email (optional)',
        ])}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Field
        label={say(locale, ['Mobile (facultatif)', 'الهاتف (اختياري)', 'Mobile (optional)'])}
        hint="0555 12 34 56"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      <Field
        label={t.changePassword.next}
        hint={t.login.passwordHint}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        maxLength={128}
      />
      <Field
        label={t.changePassword.confirm}
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        maxLength={128}
      />
      <Checkbox
        checked={terms}
        label={say(locale, [
          'J’accepte les conditions d’utilisation',
          'أوافق على شروط الاستخدام',
          'I accept the terms of use',
        ])}
        onToggle={() => setTerms((value) => !value)}
      />
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      <Button
        label={say(locale, ['Finaliser mon compte', 'إتمام حسابي', 'Finish my account'])}
        busy={busy}
        disabled={
          !terms ||
          password.length < 8 ||
          !confirm ||
          (!email.trim() && !phone.trim() && own.endsWith('.invalid'))
        }
        onPress={() => void finish()}
      />
    </Screen>
  );
}
