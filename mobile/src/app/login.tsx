import { Ionicons } from '@expo/vector-icons';
import { accountPhone } from '@/lib/account-phone';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { MfaStep } from '@/components/mfa-step';
import { Button, Field, Notice, Screen, Segmented, text } from '@/components/ui';
import { api, errorCode } from '@/lib/api';
import { SHOP_URL, shareLink } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { useSession, type Actor, type AppSpace, type SignInStep } from '@/lib/session';
import { afterSignIn } from '@/lib/navigation';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';

export default function LoginScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const [mode, setMode] = useState<'signIn' | 'register' | 'guest'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [step, setStep] = useState<SignInStep | null>(null);
  // The space chosen by an account that can both shop and sell (kept for the code step).
  const [space, setSpace] = useState<AppSpace | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function finish(next: SignInStep) {
    if (next.step === 'done') afterSignIn(next.actor);
    else setStep(next);
  }

  async function submit(code?: string, chosen: AppSpace | undefined = space) {
    setBusy(true);
    setFailure(null);
    try {
      if (mode === 'guest') {
        await session.signInGuest(email.trim(), locale);
        afterSignIn('customer');
        return;
      }
      if (mode === 'register') {
        await session.register(email.trim(), password, locale);
        afterSignIn('customer');
        return;
      }
      if (chosen !== space) setSpace(chosen);
      const next = await session.signIn(email.trim(), password, code, chosen);
      await finish(next);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  async function demo(actor: Actor) {
    setBusy(true);
    setFailure(null);
    try {
      await session.signInDemo(actor);
      afterSignIn(actor);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  async function forgot() {
    setFailure(null);
    // No mailbox behind a phone account: the reset code will come by WhatsApp later.
    if (accountPhone(email) !== null) {
      setNotice(t.login.phoneForgot);
      return;
    }
    try {
      // The reset link opens the shop website, the only page that sets a new password.
      await api('/api/v1/auth/password/forgot', {
        body: { email: email.trim(), locale, origin: SHOP_URL },
      });
      setNotice(t.login.forgotSent);
    } catch (error) {
      setFailure(errorCode(error));
    }
  }

  if (step?.step === 'space') {
    return (
      <Screen>
        <Text style={text.heading}>{t.login.spaceTitle}</Text>
        {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
        <Button
          label={t.login.spaceShop}
          busy={busy && space === 'customer'}
          disabled={busy}
          onPress={() => void submit(undefined, 'customer')}
        />
        {step.spaces.includes('seller_user') ? (
          <Button
            label={t.login.spaceSeller}
            variant="secondary"
            busy={busy && space === 'seller_user'}
            disabled={busy}
            onPress={() => void submit(undefined, 'seller_user')}
          />
        ) : null}
        {/* Admin screens in the app (owner, 2026-12-18): the two-step code is asked next. */}
        {step.spaces.includes('staff') ? (
          <Button
            label={t.login.spaceAdmin}
            variant="secondary"
            busy={busy && space === 'staff'}
            disabled={busy}
            onPress={() => void submit(undefined, 'staff')}
          />
        ) : null}
      </Screen>
    );
  }

  if (step && step.step !== 'done') {
    return (
      <Screen>
        <MfaStep step={step} busy={busy} failure={failure} onSubmit={(code) => void submit(code)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Segmented
        options={[
          ['signIn', t.login.signInTab],
          ['register', t.login.registerTab],
          ['guest', t.login.guestTab],
        ]}
        value={mode}
        onChange={(next) => {
          setMode(next);
          setFailure(null);
        }}
      />
      <Field
        // « E-mail ou téléphone » (owner, 2026-12-18): a mobile signs in like an email.
        label={mode === 'guest' ? t.login.email : t.login.emailOrPhone}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete={mode === 'guest' ? 'email' : 'username'}
        textContentType={mode === 'guest' ? 'emailAddress' : 'username'}
      />
      {mode === 'guest' ? (
        <Text style={text.muted}>{t.login.guestIntro}</Text>
      ) : (
        <Field
          label={t.login.password}
          hint={mode === 'register' ? t.login.passwordHint : undefined}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          textContentType={mode === 'register' ? 'newPassword' : 'password'}
        />
      )}
      {mode === 'register' ? (
        <View style={styles.terms}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: accepted }}
            onPress={() => setAccepted(!accepted)}
            style={styles.termsRow}
          >
            <View style={[styles.box, accepted && styles.boxOn]}>
              {accepted ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
            </View>
            <Text style={[text.body, styles.termsText]}>{t.moderation.terms}</Text>
          </Pressable>
          <Text style={text.muted}>{t.moderation.termsRule}</Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(shareLink('/legal/conditions', locale))}
            style={styles.termsLink}
          >
            <Text style={styles.linkText}>{t.moderation.termsLink}</Text>
          </Pressable>
        </View>
      ) : null}
      {failure ? (
        <Notice tone="error">
          {mode === 'guest' && failure === 'ACCOUNT_CONFLICT'
            ? t.login.guestExists
            : errorMessage(t, failure)}
        </Notice>
      ) : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      <Button
        label={
          mode === 'signIn'
            ? t.login.submitSignIn
            : mode === 'guest'
              ? t.login.submitGuest
              : t.login.submitRegister
        }
        busy={busy}
        disabled={
          !email.trim() || (mode !== 'guest' && !password) || (mode === 'register' && !accepted)
        }
        onPress={() => void submit()}
      />
      {mode === 'signIn' ? (
        <Pressable
          accessibilityRole="button"
          disabled={!email.trim()}
          onPress={() => void forgot()}
          style={styles.link}
        >
          <Text style={[text.link, !email.trim() && { color: colors.muted }]}>
            {t.login.forgot}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.replace('/seller-register')}
        style={styles.link}
      >
        <Text style={text.link}>{t.login.sellerRegister}</Text>
      </Pressable>
      {__DEV__ ? (
        // Local testing only: hidden in release builds; the endpoint exists only on a local API.
        <>
          <Button
            label={t.login.demo}
            variant="secondary"
            busy={busy}
            onPress={() => void demo('customer')}
          />
          <Button
            label={t.login.demoSeller}
            variant="secondary"
            busy={busy}
            onPress={() => void demo('seller')}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  terms: {
    gap: 8,
    padding: 14,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.soft,
    borderRadius: 12,
  },
  termsRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 44 },
  termsText: { flex: 1 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  termsLink: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.primary, fontWeight: '700' },
});
