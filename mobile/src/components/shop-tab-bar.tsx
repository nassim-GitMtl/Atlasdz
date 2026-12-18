import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { useCart } from '@/lib/cart';
import { fontFor } from '@/lib/fonts';
import { useI18n } from '@/lib/i18n';
import { colors, tabBarStyle } from '@/lib/theme';

/**
 * The shop's five tabs under every client screen, not only on the tab screens (owner,
 * 2026-12-17; canvas 2b shows them under the product page). Same look as the tab bar.
 */
export function ShopTabBar({ active }: { readonly active?: string }) {
  const { t, rtl } = useI18n();
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const tabs: readonly (readonly [string, Href, keyof typeof Ionicons.glyphMap, string])[] = [
    ['index', '/', 'home-outline', t.tabs.home],
    ['favorites', '/favorites', 'heart-outline', t.tabs.favorites],
    ['cart', '/cart', 'cart-outline', t.tabs.cart],
    ['orders', '/orders', 'receipt-outline', t.tabs.orders],
    ['account', '/account', 'person-circle-outline', t.tabs.account],
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, tabBarStyle(insets.bottom), { borderTopWidth: 1 }]}
    >
      {tabs.map(([name, href, icon, label]) => {
        const on = active === name;
        const color = on ? colors.primary : colors.muted;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={
              name === 'cart' && cart.count > 0 ? `${label}, ${cart.count}` : label
            }
            onPress={() => router.navigate(href)}
            style={styles.tab}
          >
            <View>
              <Ionicons name={icon} size={24} color={color} />
              {name === 'cart' && cart.count > 0 ? (
                <View style={styles.badge}>
                  <Text style={[styles.badgeText, { fontFamily: fontFor(800, rtl) }]}>
                    {cart.count > 99 ? '99+' : cart.count}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[styles.label, { color, fontFamily: fontFor(700, rtl) }]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, lineHeight: 15 },
  badge: {
    position: 'absolute',
    top: -4,
    end: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, color: colors.amberInk },
});
