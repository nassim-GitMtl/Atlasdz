import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useNotificationCenter } from '@/components/notification-center';
import { Text } from '@/components/text';

import { Badge, Button, Card, Empty, ListRow, Notice, Screen, text } from '@/components/ui';
import { SpaceRow } from '@/components/space-row';
import { errorCode } from '@/lib/api';
import { webPage } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { phoneOfAccountEmail } from '@/lib/account-phone';
import { colors } from '@/lib/theme';
import type { Locale, PhoneStatus } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

export default function AccountScreen() {
  const { t, locale, setLocale } = useI18n();
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const phone = useRequest(signedIn ? 'phone' : null, () =>
    session.request<PhoneStatus>('/api/v1/account/phone'),
  );
  // Notifications open as a popup (owner, 2026-12-18), as from the bell.
  const notifications = useNotificationCenter();
  // WhatsApp updates (owner, 2026-12-10): the customer's choice, off by default.
  const whatsapp = useRequest(signedIn ? 'whatsapp' : null, () =>
    session.request<{ optedIn: boolean }>('/api/v1/account/whatsapp'),
  );
  const toggleWhatsApp = async () => {
    try {
      await session.request('/api/v1/account/whatsapp', {
        body: { optedIn: !(whatsapp.data?.optedIn ?? false) },
      });
    } finally {
      await whatsapp.reload();
    }
  };
  // Cart reminders (owner, 2026-12-18): on unless the customer turns them off.
  const cartReminders = useRequest(signedIn ? 'cart-reminders' : null, () =>
    session.request<{ enabled: boolean }>('/api/v1/account/cart-reminders'),
  );
  const toggleCartReminders = async () => {
    try {
      await session.request('/api/v1/account/cart-reminders', {
        body: { enabled: !(cartReminders.data?.enabled ?? true) },
      });
    } finally {
      await cartReminders.reload();
    }
  };
  // The customer's own delivery history (owner, 2026-12-20): what shops see.
  const history = useRequest(signedIn ? 'delivery-history' : null, () =>
    session.request<{
      deliveredOrders: number;
      recentFailedDeliveries: number;
      cancelledOrders: number;
    }>('/api/v1/account/phone/delivery-history'),
  );
  // Deals list (owner, 2026-12-20): on unless the customer turns it off.
  const deals = useRequest(signedIn ? 'deals' : null, () =>
    session.request<{ enabled: boolean }>('/api/v1/account/deals'),
  );
  const toggleDeals = async () => {
    try {
      await session.request('/api/v1/account/deals', {
        body: { enabled: !(deals.data?.enabled ?? true), source: 'ACCOUNT' },
      });
    } finally {
      await deals.reload();
    }
  };
  const { refreshAccount } = session;
  const reloadPhone = phone.reload;
  useFocusEffect(
    useCallback(() => {
      void refreshAccount();
      void reloadPhone();
    }, [refreshAccount, reloadPhone]),
  );
  const [resent, setResent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const open = (path: string) => void WebBrowser.openBrowserAsync(webPage(path, locale));

  async function resend() {
    if (!session.account) return;
    try {
      await session.request('/api/v1/auth/email/resend', {
        body: { email: session.account.email },
      });
      setResent(true);
    } catch (error) {
      setFailure(errorCode(error));
    }
  }

  const languages: [Locale, string][] = [
    ['fr', 'Français'],
    ['ar', 'العربية'],
    ['en', 'English'],
  ];

  return (
    <Screen>
      {!signedIn ? (
        <Empty
          icon="person-circle-outline"
          text={t.account.signedOut}
          action={<Button label={t.account.signIn} onPress={() => router.push('/login')} />}
        />
      ) : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {signedIn && session.account?.guest ? (
        // « Finaliser mon compte » (owner, 2026-12-18): keeps every order made without an account.
        <Card>
          <Text style={text.body}>
            {locale === 'ar'
              ? 'طلبت بدون حساب: اختر كلمة مرور لتجد طلباتك من أي جهاز.'
              : locale === 'en'
                ? 'You ordered without an account: choose a password to find your orders from any device.'
                : 'Vous avez commandé sans compte : choisissez un mot de passe pour retrouver vos commandes depuis n’importe quel appareil.'}
          </Text>
          <Button
            label={
              locale === 'ar'
                ? 'إتمام حسابي'
                : locale === 'en'
                  ? 'Finish my account'
                  : 'Finaliser mon compte'
            }
            onPress={() => router.push('/finish-account')}
          />
        </Card>
      ) : null}
      {signedIn && session.account && phoneOfAccountEmail(session.account.email) ? (
        // Signed up with a mobile (owner, 2026-12-18): that number is the sign-in.
        <Card>
          <Text style={text.muted}>{t.account.phone}</Text>
          <Text style={text.heading}>{phoneOfAccountEmail(session.account.email)}</Text>
        </Card>
      ) : signedIn && session.account && !session.account.email.endsWith('.invalid') ? (
        <Card>
          <Text style={text.muted}>{t.account.email}</Text>
          <Text style={text.heading}>{session.account.email}</Text>
          <Badge
            label={session.account.emailVerified ? t.account.verified : t.account.unverified}
            tone={session.account.emailVerified ? 'good' : 'wait'}
          />
          {!session.account.emailVerified ? (
            resent ? (
              <Notice tone="success">{t.account.resent}</Notice>
            ) : (
              <Button label={t.account.resend} variant="secondary" onPress={() => void resend()} />
            )
          ) : null}
        </Card>
      ) : null}
      {signedIn && phone.data && (phone.data.required || phone.data.verified) ? (
        <Card>
          <Text style={text.muted}>{t.account.phone}</Text>
          <Text style={text.heading}>{phone.data.phone ?? t.account.phoneMissing}</Text>
          {phone.data.verified ? (
            <Badge label={t.account.verified} tone="good" />
          ) : (
            <Button
              label={t.account.phoneVerify}
              variant="secondary"
              onPress={() => router.push('/phone')}
            />
          )}
        </Card>
      ) : null}
      <SpaceRow />
      {signedIn ? (
        <Card>
          <ListRow
            icon="notifications-outline"
            label={t.account.notifications}
            badge={notifications.unread}
            onPress={notifications.open}
          />
          <ListRow
            icon="location-outline"
            label={t.account.addresses}
            onPress={() => router.push('/addresses')}
          />
          <ListRow
            icon="alarm-outline"
            label={t.account.stockAlerts}
            onPress={() => router.push('/alerts')}
          />
          <ListRow
            icon="logo-whatsapp"
            label={
              locale === 'ar'
                ? 'المتابعة عبر واتساب'
                : locale === 'en'
                  ? 'WhatsApp updates'
                  : 'Suivi par WhatsApp'
            }
            detail={
              whatsapp.data?.optedIn
                ? locale === 'ar'
                  ? 'مفعّل'
                  : locale === 'en'
                    ? 'On'
                    : 'Activé'
                : locale === 'ar'
                  ? 'غير مفعّل'
                  : locale === 'en'
                    ? 'Off'
                    : 'Désactivé'
            }
            onPress={() => void toggleWhatsApp()}
          />
          {cartReminders.data ? (
            <ListRow
              icon="cart-outline"
              label={
                locale === 'ar'
                  ? 'تذكيرات السلة'
                  : locale === 'en'
                    ? 'Cart reminders'
                    : 'Rappels de panier'
              }
              detail={
                cartReminders.data.enabled
                  ? locale === 'ar'
                    ? 'مفعّل'
                    : locale === 'en'
                      ? 'On'
                      : 'Activé'
                  : locale === 'ar'
                    ? 'غير مفعّل'
                    : locale === 'en'
                      ? 'Off'
                      : 'Désactivé'
              }
              onPress={() => void toggleCartReminders()}
            />
          ) : null}
          {history.data ? (
            <ListRow
              icon="cube-outline"
              label={say(locale, [
                'Mon historique de livraison',
                'سجل التوصيل الخاص بي',
                'My delivery history',
              ])}
              detail={say(locale, [
                `✓ ${history.data.deliveredOrders} livrée(s) · ✕ ${history.data.recentFailedDeliveries} refusée(s) (90 j)`,
                `✓ ${history.data.deliveredOrders} مُسلَّم · ✕ ${history.data.recentFailedDeliveries} مرفوض (90 يومًا)`,
                `✓ ${history.data.deliveredOrders} delivered · ✕ ${history.data.recentFailedDeliveries} refused (90 d)`,
              ])}
              onPress={() =>
                Alert.alert(
                  say(locale, ['Historique de livraison', 'سجل التوصيل', 'Delivery history']),
                  say(locale, [
                    'Les boutiques voient ces nombres (jamais les noms des autres boutiques). À partir de 2 colis refusés en 90 jours, la boutique vous appelle avant d’envoyer ; à partir de 3, le paiement à la livraison est suspendu.',
                    'ترى المتاجر هذه الأعداد (دون أسماء المتاجر الأخرى). ابتداءً من طردين مرفوضين خلال 90 يومًا يتصل بك المتجر قبل الإرسال؛ وابتداءً من 3 يُعلَّق الدفع عند الاستلام.',
                    'Shops see these numbers (never other shops’ names). From 2 refused parcels in 90 days, the shop calls you before sending; from 3, cash on delivery is suspended.',
                  ]),
                )
              }
            />
          ) : null}
          {deals.data ? (
            <ListRow
              icon="pricetags-outline"
              label={say(locale, ['Bons plans et nouveautés', 'العروض والجديد', 'Deals and news'])}
              detail={
                deals.data.enabled
                  ? say(locale, ['Activé', 'مفعّل', 'On'])
                  : say(locale, ['Désactivé', 'غير مفعّل', 'Off'])
              }
              onPress={() => void toggleDeals()}
            />
          ) : null}
          <ListRow
            icon="chatbubble-ellipses-outline"
            label={locale === 'ar' ? 'الرسائل' : 'Messages'}
            onPress={() => router.push('/messages')}
          />
          <ListRow
            icon="chatbubbles-outline"
            label={t.account.help}
            onPress={() => router.push('/support')}
          />
          <ListRow
            icon="eye-off-outline"
            label={t.moderation.listTitle}
            onPress={() => router.push('/blocked')}
          />
          <ListRow
            icon="phone-portrait-outline"
            label={t.account.devices}
            onPress={() => router.push('/sessions')}
          />
          <ListRow
            icon="key-outline"
            label={t.changePassword.title}
            onPress={() => router.push('/change-password')}
          />
        </Card>
      ) : (
        <Card>
          <Text style={text.heading}>{t.account.sell}</Text>
          <Text style={text.muted}>{t.account.sellHint}</Text>
          <Button
            label={t.login.sellerRegister}
            variant="secondary"
            onPress={() => router.push('/seller-register')}
          />
        </Card>
      )}
      <Card>
        <Text style={text.heading}>{t.account.language}</Text>
        <View style={styles.languages}>
          {languages.map(([code, label]) => (
            <Pressable
              key={code}
              accessibilityRole="button"
              accessibilityState={{ selected: locale === code }}
              onPress={() => void setLocale(code)}
              style={[styles.language, locale === code && styles.languageActive]}
            >
              <Text style={[text.link, locale === code && styles.languageTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={text.muted}>{t.account.restartNote}</Text>
      </Card>
      <Card>
        <Text style={text.heading}>{t.account.legal}</Text>
        {!signedIn && (
          <ListRow
            icon="help-circle-outline"
            label={t.account.help}
            onPress={() => open('/support')}
          />
        )}
        <ListRow
          icon="document-text-outline"
          label={t.account.notice}
          onPress={() => open('/legal/mentions-legales')}
        />
        <ListRow
          icon="reader-outline"
          label={t.account.terms}
          onPress={() => open('/legal/conditions')}
        />
        <ListRow
          icon="shield-checkmark-outline"
          label={t.account.privacy}
          onPress={() => open('/legal/confidentialite')}
        />
        {signedIn ? (
          <ListRow
            icon="download-outline"
            label={t.account.data}
            onPress={() => open('/account')}
          />
        ) : null}
      </Card>
      {signedIn ? (
        <>
          <Button
            label={t.account.signOut}
            variant="secondary"
            onPress={() => void session.signOut()}
          />
          <Button
            label={t.account.delete}
            variant="secondary"
            onPress={() => router.push('/delete-account')}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  languages: { flexDirection: 'row', gap: 10 },
  language: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  languageActive: { backgroundColor: colors.olive },
  languageTextActive: { color: colors.card },
});
