import { HeaderActions } from '@/components/space-pill';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabIcon } from '@/components/tab-icon';
import { say } from '@/lib/admin';
import { fontFor } from '@/lib/fonts';
import { useI18n } from '@/lib/i18n';
import { colors, tabBarStyle } from '@/lib/theme';

/** Admin mode (owner, 2026-12-18) opens on its summary. */
export const unstable_settings = { anchor: 'admin-home' };

export default function AdminTabs() {
  const { locale, rtl } = useI18n();
  const insets = useSafeAreaInsets();
  const tab = (
    name: string,
    icon: Parameters<typeof TabIcon>[0]['name'],
    fr: string,
    ar: string,
    en: string,
  ) => (
    <Tabs.Screen
      name={name}
      options={{
        title: say(locale, fr, ar, en),
        tabBarIcon: ({ color, size }) => <TabIcon name={icon} color={color} size={size} />,
      }}
    />
  );
  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: tabBarStyle(insets.bottom),
        headerTintColor: '#fff',
        headerTitleStyle: { fontFamily: fontFor(800, rtl), color: '#fff' },
        headerStyle: { backgroundColor: colors.navy },
        // Back to the shop or the seller space from every screen (owner, 2026-12-19).
        headerRight: () => <HeaderActions />,
        headerShadowVisible: false,
        tabBarLabelStyle: { fontFamily: fontFor(700, rtl), fontSize: 11, lineHeight: 15 },
      }}
    >
      {tab('admin-home', 'speedometer-outline', 'Accueil', 'الرئيسية', 'Home')}
      {tab('admin-shops', 'storefront-outline', 'Boutiques', 'المتاجر', 'Shops')}
      {tab('admin-orders', 'receipt-outline', 'Commandes', 'الطلبات', 'Orders')}
      {tab('admin-reports', 'flag-outline', 'Signalements', 'البلاغات', 'Reports')}
      {tab('admin-more', 'ellipsis-horizontal-circle-outline', 'Plus', 'المزيد', 'More')}
    </Tabs>
  );
}
