import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useNotificationCenter } from '@/components/notification-center';
import { Text } from '@/components/text';

import { Badge, Button, Card, ListRow, Notice, Screen, text } from '@/components/ui';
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
  // « Contactez-nous » (owner, 2026-12-22): unread answers from the team, for the badge.
  const contact = useRequest(signedIn && !session.account?.guest ? 'contact' : null, () =>
    session.request<{ unread: number }>('/api/v1/contact'),
  );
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
        // Welcome card (owner, 2026-12-22): what an account really gives, then sign in or up.
        <View style={styles.welcome}>
          <View style={styles.welcomeHead}>
            <Ionicons name="person-circle-outline" size={44} color={colors.card} />
            <Text style={styles.welcomeTitle}>
              {say(locale, [
                'Bienvenue sur atlas dz',
                'مرحبًا بك في atlas dz',
                'Welcome to atlas dz',
              ])}
            </Text>
          </View>
          {[
            say(locale, [
              'Commandez et payez à la livraison',
              'اطلب وادفع عند الاستلام',
              'Order and pay on delivery',
            ]),
            say(locale, ['Suivez vos commandes', 'تابع طلباتك', 'Follow your orders']),
            say(locale, [
              'Gardez vos favoris sur tous vos appareils',
              'احتفظ بمفضلاتك على كل أجهزتك',
              'Keep your favourites on all your devices',
            ]),
          ].map((line) => (
            <View key={line} style={styles.welcomeLine}>
              <Ionicons name="checkmark-circle" size={20} color={colors.amber} />
              <Text style={styles.welcomeText}>{line}</Text>
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/login')}
            style={({ pressed }) => [styles.welcomePrimary, pressed && styles.pressed]}
          >
            <Text style={styles.welcomePrimaryText}>
              {say(locale, ['Se connecter', 'تسجيل الدخول', 'Sign in'])}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/login?mode=register')}
            style={({ pressed }) => [styles.welcomeSecondary, pressed && styles.pressed]}
          >
            <Text style={styles.welcomeSecondaryText}>
              {say(locale, ['Créer un compte', 'إنشاء حساب', 'Create an account'])}
            </Text>
          </Pressable>
        </View>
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
            icon="mail-outline"
            label={say(locale, ['Contactez-nous', 'اتصل بنا', 'Contact us'])}
            detail={say(locale, [
              'Écrire à l’équipe Atlas DZ',
              'راسل فريق أطلس',
              'Write to the Atlas DZ team',
            ])}
            {...(contact.data?.unread ? { badge: contact.data.unread } : {})}
            onPress={() => router.push('/contact')}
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
          <ListRow
            icon="storefront-outline"
            label={t.account.sell}
            detail={say(locale, ['Créez votre boutique', 'أنشئ متجرك', 'Create your shop'])}
            onPress={() => router.push('/seller-register')}
          />
        </Card>
      )}
      <Card>
        {signedIn ? <Text style={text.heading}>{t.account.legal}</Text> : null}
        <ListRow
          icon="globe-outline"
          label={t.account.language}
          detail={languages.find(([code]) => code === locale)?.[1] ?? ''}
          onPress={() =>
            // The app restarts to change the reading direction.
            Alert.alert(t.account.language, t.account.restartNote, [
              ...languages.map(([code, label]) => ({
                text: label,
                onPress: () => void setLocale(code),
              })),
              { text: t.common.cancel, style: 'cancel' as const },
            ])
          }
        />
        {!signedIn && (
          <ListRow
            icon="help-circle-outline"
            label={t.account.help}
            onPress={() => open('/support')}
          />
        )}
        {!signedIn && (
          <ListRow
            icon="mail-outline"
            label={say(locale, ['Contactez-nous', 'اتصل بنا', 'Contact us'])}
            onPress={() => router.push('/contact')}
          />
        )}
        {signedIn ? (
          <ListRow
            icon="download-outline"
            label={t.account.data}
            onPress={() => open('/account')}
          />
        ) : null}
      </Card>
      {signedIn ? (
        <Button
          label={t.account.signOut}
          variant="secondary"
          onPress={() => void session.signOut()}
        />
      ) : null}
      {/* Legal pages and account deletion stay reachable but small, so they are not
          touched by mistake (owner, 2026-12-22). */}
      <View style={styles.legal}>
        {(
          [
            [t.account.notice, '/legal/mentions-legales'],
            [t.account.terms, '/legal/conditions'],
            [t.account.privacy, '/legal/confidentialite'],
          ] as const
        ).map(([label, path]) => (
          <Pressable key={path} accessibilityRole="link" hitSlop={8} onPress={() => open(path)}>
            <Text style={styles.legalLink}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {signedIn ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          style={styles.delete}
          onPress={() => router.push('/delete-account')}
        >
          <Text style={styles.legalLink}>{t.account.delete}</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  welcome: { gap: 12, padding: 20, borderRadius: 16, backgroundColor: colors.navy },
  welcomeHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  welcomeTitle: { flex: 1, color: colors.card, fontSize: 22, fontWeight: '800' },
  welcomeLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  welcomeText: { flex: 1, color: colors.card, fontSize: 15 },
  welcomePrimary: {
    minHeight: 50,
    marginTop: 4,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amber,
  },
  welcomePrimaryText: { color: colors.navy, fontSize: 16, fontWeight: '800' },
  welcomeSecondary: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeSecondaryText: { color: colors.card, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.85 },
  legal: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 16,
    rowGap: 8,
    marginTop: 8,
  },
  legalLink: { color: colors.muted, fontSize: 12 },
  delete: { alignSelf: 'center', marginTop: 12, marginBottom: 8 },
});
