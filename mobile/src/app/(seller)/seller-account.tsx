import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import type { ComponentProps } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { HolidayCard } from '@/components/holiday-card';
import { LogoCard } from '@/components/logo-card';
import { PushCard } from '@/components/push-notifications';
import { ShopHeader } from '@/components/shop-header';
import { SpaceRow } from '@/components/space-row';
import { Button, Card, ListRow, Notice, Screen, Section, Tile, TileGrid } from '@/components/ui';
import { SELLER_CENTER_URL, webPage } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { hubTiles, type HubTileKey, type NextStep } from '@/lib/seller-hub';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import type { Locale, ShopProfile } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type Icon = ComponentProps<typeof Tile>['icon'];

const NEXT_ROUTE: Record<NextStep, string> = {
  PROFILE: '/seller/profile',
  PHONE: '/seller/phones',
  DELIVERY: '/seller/delivery',
  PRODUCTS: '/seller/product/new',
  DETAILS: '/seller/product/new',
};

/** Seller « Compte » hub (redesign approved 2026-12-22): shop header, tiles, then rows. */
export default function SellerAccountScreen() {
  const { t, locale, setLocale } = useI18n();
  const session = useSession();
  const seller = session.seller;
  const owner = seller?.role !== 'STAFF';
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  // Which set-up steps are left (owner only, as before).
  const progress = useRequest(owner ? 'seller-onboarding' : null, () =>
    session.request<{ steps: { key: string; done: boolean }[] }>('/api/v1/seller/onboarding'),
  );
  // The shop's name, as on « Présentation de la boutique » (same request, shared cache).
  const profile = useRequest(owner ? 'seller-profile' : null, () =>
    session.request<ShopProfile>('/api/v1/seller/profile'),
  );
  // Team answers not read yet, on « Aide Atlas » (owner, 2026-12-22).
  const help = useRequest('team-tickets-unread', () =>
    session.request<{ unread: number }>('/api/v1/seller/team-tickets'),
  );
  const steps = progress.data?.steps ?? null;
  const todo = (key: string) =>
    steps?.some((step) => step.key === key && !step.done)
      ? words('À compléter', 'يحتاج إكمالًا', 'To complete')
      : undefined;
  const open = (path: string) => void WebBrowser.openBrowserAsync(webPage(path, locale));
  const languages: [Locale, string][] = [
    ['fr', 'Français'],
    ['ar', 'العربية'],
    ['en', 'English'],
  ];
  const tiles = seller ? hubTiles({ role: seller.role ?? 'OWNER', status: seller.status }) : [];
  const approved = seller?.status === 'APPROVED';
  const tile: Partial<
    Record<HubTileKey, { icon: Icon; label: string; todo?: string; onPress: () => void }>
  > = {
    profile: {
      icon: 'storefront-outline',
      label: words('Présentation', 'تقديم المتجر', 'Presentation'),
      todo: todo('PROFILE'),
      onPress: () => router.push('/seller/profile'),
    },
    phones: {
      icon: 'call-outline',
      label: words('Téléphones et WhatsApp', 'الهواتف وواتساب', 'Phones & WhatsApp'),
      todo: todo('PHONE'),
      onPress: () => router.push('/seller/phones'),
    },
    socials: {
      icon: 'logo-instagram',
      label: words('Réseaux sociaux', 'مواقع التواصل', 'Social networks'),
      onPress: () => router.push('/seller/socials'),
    },
    delivery: {
      icon: 'car-outline',
      label: words('Livraison', 'التوصيل', 'Delivery'),
      todo: todo('DELIVERY'),
      onPress: () => router.push('/seller/delivery'),
    },
    coupons: {
      icon: 'pricetag-outline',
      label: t.coupons.title,
      onPress: () => router.push('/seller/coupons'),
    },
    preorders: {
      icon: 'airplane-outline',
      label: t.seller.preorders,
      onPress: () => router.push('/seller/preorders'),
    },
    ...(SELLER_CENTER_URL
      ? {
          promote: {
            icon: 'megaphone-outline' as const,
            label: words('Mise en avant', 'الترويج', 'Promotion'),
            onPress: () =>
              void WebBrowser.openBrowserAsync(`${SELLER_CENTER_URL}/promote?lang=${locale}`),
          },
        }
      : {}),
    team: {
      icon: 'people-outline',
      label: t.team.title,
      onPress: () => router.push('/seller/team'),
    },
  };
  const grid = (keys: readonly HubTileKey[]) => {
    const shown = keys.filter((key) => tiles.includes(key) && tile[key]);
    if (shown.length === 0) return null;
    return (
      <TileGrid>
        {shown.map((key) => {
          const item = tile[key]!;
          return (
            <Tile
              key={key}
              icon={item.icon}
              label={item.label}
              todo={item.todo}
              onPress={item.onPress}
            />
          );
        })}
      </TileGrid>
    );
  };
  // « Vendre plus » is for an approved shop; before that, pre-orders stay under « Ma boutique ».
  const shopKeys: HubTileKey[] = approved
    ? ['profile', 'phones', 'socials', 'delivery']
    : ['profile', 'phones', 'socials', 'delivery', 'preorders'];
  const sellMore = approved ? grid(['coupons', 'preorders', 'promote', 'team']) : null;
  return (
    <Screen>
      {seller ? (
        <ShopHeader
          seller={seller}
          name={owner ? (profile.data?.current.name ?? null) : null}
          steps={owner ? steps : null}
          onNext={(step) => router.push(NEXT_ROUTE[step] as never)}
        />
      ) : null}
      {!owner ? <Notice tone="info">{t.seller.teamMember}</Notice> : null}
      <Section title={words('Ma boutique', 'متجري', 'My shop')}>
        {grid(shopKeys)}
        {tiles.includes('holiday') ? <HolidayCard /> : null}
        {tiles.includes('logo') ? <LogoCard /> : null}
      </Section>
      {sellMore ? (
        <Section title={words('Vendre plus', 'بيع المزيد', 'Sell more')}>{sellMore}</Section>
      ) : null}
      <Section title={words('Aide et messages', 'المساعدة والرسائل', 'Help & messages')}>
        <Card>
          <ListRow
            icon="chatbubbles-outline"
            label={words('Aide Atlas', 'مساعدة أطلس', 'Atlas help')}
            detail={words('Écrire à l’équipe Atlas', 'راسل فريق أطلس', 'Write to the Atlas team')}
            badge={help.data?.unread || undefined}
            onPress={() => router.push('/seller/help')}
          />
          <ListRow
            icon="chatbubble-ellipses-outline"
            label={words('Messages clients', 'رسائل العملاء', 'Customer messages')}
            onPress={() => router.push('/messages')}
          />
          <ListRow
            icon="notifications-outline"
            label={t.account.notifications}
            onPress={() => router.push('/notifications')}
          />
          <ListRow
            icon="help-buoy-outline"
            label={t.account.help}
            onPress={() => router.push('/support')}
          />
        </Card>
      </Section>
      <Section title={words('Réglages', 'الإعدادات', 'Settings')}>
        <PushCard />
        <Card>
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
        <SpaceRow />
      </Section>
      <Button
        label={t.account.signOut}
        variant="secondary"
        onPress={() => void session.signOut()}
      />
      <View style={styles.legal}>
        <Pressable
          accessibilityRole="link"
          style={styles.legalHit}
          onPress={() => open('/legal/conditions')}
        >
          <Text style={styles.legalLink}>{t.account.terms}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          style={styles.legalHit}
          onPress={() => open('/legal/confidentialite')}
        >
          <Text style={styles.legalLink}>{t.account.privacy}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  legal: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 16,
    rowGap: 8,
    marginBottom: 8,
  },
  legalHit: { minHeight: 44, justifyContent: 'center' },
  legalLink: { color: colors.muted, fontSize: 12 },
});
