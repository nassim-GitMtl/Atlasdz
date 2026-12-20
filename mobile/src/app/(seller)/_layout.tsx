import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NotificationBell, useNotificationCenter } from '@/components/notification-center';
import { HeaderActions } from '@/components/space-pill';
import { TabIcon } from '@/components/tab-icon';
import { fontFor } from '@/lib/fonts';
import { useI18n } from '@/lib/i18n';
import { colors, tabBarStyle } from '@/lib/theme';

/** Seller mode opens on the dashboard: the group has no index route, so it is named here. */
export const unstable_settings = { anchor: 'dashboard' };

export default function SellerTabs() {
  const { t, rtl } = useI18n();
  const insets = useSafeAreaInsets();
  // The bell and the orders still to handle (owner, 2026-12-20).
  const { ordersWaiting } = useNotificationCenter();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.olive,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: tabBarStyle(insets.bottom),
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fontFor(800, rtl) },
        headerStyle: { backgroundColor: colors.card },
        headerShadowVisible: false,
        // Back to the shop or the team from every screen (owner, 2026-12-19).
        headerRight: () => (
          <HeaderActions tone="light" bell={<NotificationBell color={colors.ink} />} />
        ),
        tabBarLabelStyle: { fontFamily: fontFor(700, rtl), fontSize: 11, lineHeight: 15 },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t.tabs.dashboard,
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="speedometer-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="seller-orders"
        options={{
          title: t.tabs.orders,
          tabBarBadge: ordersWaiting > 0 ? (ordersWaiting > 99 ? '99+' : ordersWaiting) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.olive, color: '#fff', fontSize: 11 },
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="receipt-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="catalog"
        options={{
          title: t.tabs.catalog,
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="pricetags-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="seller-account"
        options={{
          title: t.tabs.account,
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="person-circle-outline" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
