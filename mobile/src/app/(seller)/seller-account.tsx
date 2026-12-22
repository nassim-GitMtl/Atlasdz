import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { HolidayCard } from '@/components/holiday-card';
import { LogoCard } from '@/components/logo-card';
import { SpaceRow } from '@/components/space-row';
import { PushCard } from '@/components/push-notifications';
import { Badge, Button, Card, ListRow, Screen, text, Notice } from '@/components/ui';
import { webPage } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useRequest } from '@/lib/use-request';
import { colors } from '@/lib/theme';
import type { Locale } from '@/lib/types';

export default function SellerAccountScreen() {
  const { t, locale, setLocale } = useI18n();
  const session = useSession();
  const status = session.seller?.status;
  // Which set-up steps are left: shown next to the profile and legal rows.
  const progress = useRequest(session.seller?.role === 'STAFF' ? null : 'seller-onboarding', () =>
    session.request<{ steps: { key: string; done: boolean }[] }>('/api/v1/seller/onboarding'),
  );
  const todo = (key: string) =>
    progress.data?.steps.some((step) => step.key === key && !step.done)
      ? locale === 'ar'
        ? 'يحتاج إكمالًا'
        : locale === 'en'
          ? 'To complete'
          : 'À compléter'
      : undefined;
  // Team answers not read yet, on « Aide Atlas » (owner, 2026-12-22).
  const help = useRequest('team-tickets-unread', () =>
    session.request<{ unread: number }>('/api/v1/seller/team-tickets'),
  );
  const open = (path: string) => void WebBrowser.openBrowserAsync(webPage(path, locale));
  const languages: [Locale, string][] = [
    ['fr', 'Français'],
    ['ar', 'العربية'],
    ['en', 'English'],
  ];
  return (
    <Screen>
      <SpaceRow />
      <PushCard />
      {status ? (
        <Card>
          <Badge
            label={t.seller[status]}
            tone={status === 'APPROVED' ? 'good' : status === 'PENDING_REVIEW' ? 'wait' : 'bad'}
          />
          {status === 'PENDING_REVIEW' ? (
            <Text style={text.muted}>{t.seller.pendingNote}</Text>
          ) : null}
        </Card>
      ) : null}
      <Card>
        <ListRow
          icon="chatbubbles-outline"
          label={locale === 'ar' ? 'مساعدة أطلس' : locale === 'en' ? 'Atlas help' : 'Aide Atlas'}
          detail={
            locale === 'ar'
              ? 'راسل فريق أطلس'
              : locale === 'en'
                ? 'Write to the Atlas team'
                : 'Écrire à l’équipe Atlas'
          }
          badge={help.data?.unread || undefined}
          onPress={() => router.push('/seller/help')}
        />
      </Card>
      {/* Shop settings are the owner's; team members handle orders, delivery and support. */}
      {session.seller?.role === 'STAFF' ? (
        <Notice tone="info">{t.seller.teamMember}</Notice>
      ) : (
        <>
          <Card>
            {session.seller?.status === 'APPROVED' && session.seller.slug ? (
              <ListRow
                icon="open-outline"
                label={
                  locale === 'ar'
                    ? 'عرض متجري'
                    : locale === 'en'
                      ? 'View my shop'
                      : 'Voir ma boutique'
                }
                onPress={() => open(`/store/${session.seller?.slug ?? ''}`)}
              />
            ) : null}
            <ListRow
              icon="storefront-outline"
              label={
                locale === 'ar'
                  ? 'تقديم المتجر'
                  : locale === 'en'
                    ? 'Shop presentation'
                    : 'Présentation de la boutique'
              }
              detail={todo('PROFILE')}
              onPress={() => router.push('/seller/profile')}
            />
            {/* Legal details are no longer asked (owner, 2026-12-12); the phones took their place. */}
            <ListRow
              icon="call-outline"
              label={
                locale === 'ar'
                  ? 'هواتف المتجر'
                  : locale === 'en'
                    ? 'Shop phones'
                    : 'Téléphones de la boutique'
              }
              detail={todo('PHONE')}
              onPress={() => router.push('/seller/phones')}
            />
            <ListRow
              icon="logo-whatsapp"
              label={
                locale === 'ar'
                  ? 'واتساب المتجر'
                  : locale === 'en'
                    ? 'Shop WhatsApp'
                    : 'WhatsApp de la boutique'
              }
              onPress={() => router.push('/seller/whatsapp')}
            />
          </Card>
          <HolidayCard />
          {session.seller?.status === 'APPROVED' || session.seller?.status === 'PENDING_REVIEW' ? (
            <LogoCard />
          ) : null}
        </>
      )}
      <Card>
        <ListRow
          icon="airplane-outline"
          label={t.seller.preorders}
          onPress={() => router.push('/seller/preorders')}
        />
        <ListRow
          icon="car-outline"
          label={t.seller.delivery}
          onPress={() => router.push('/seller/delivery')}
        />
        <ListRow
          icon="business-outline"
          label={
            locale === 'ar'
              ? 'مكاتب الشحن'
              : locale === 'en'
                ? 'Shipping offices'
                : 'Bureaux d’expédition'
          }
          onPress={() => router.push('/seller/offices')}
        />
        {/* Discount codes change the shop's prices: the owner's, once the shop is approved. */}
        {session.seller?.role !== 'STAFF' && session.seller?.status === 'APPROVED' ? (
          <ListRow
            icon="pricetag-outline"
            label={t.coupons.title}
            onPress={() => router.push('/seller/coupons')}
          />
        ) : null}
        {session.seller?.role !== 'STAFF' && session.seller?.status === 'APPROVED' ? (
          <ListRow
            icon="people-outline"
            label={t.team.title}
            onPress={() => router.push('/seller/team')}
          />
        ) : null}
        <ListRow
          icon="notifications-outline"
          label={t.account.notifications}
          onPress={() => router.push('/notifications')}
        />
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
      </Card>
      <Card>
        <Text style={text.heading}>{t.account.legal}</Text>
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
      </Card>
      <Button
        label={t.account.signOut}
        variant="secondary"
        onPress={() => void session.signOut()}
      />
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
