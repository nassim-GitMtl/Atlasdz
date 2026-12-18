import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { LoadState, Notice, Screen, text } from '@/components/ui';
import { say } from '@/lib/admin';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import { useRequest } from '@/lib/use-request';

type Metrics = Record<string, number>;

/** What waits for the team, then the marketplace's figures (the website's admin summary). */
export default function AdminHome() {
  const { locale } = useI18n();
  const session = useSession();
  const metrics = useRequest('admin-dashboard', () =>
    session.request<Metrics>('/api/v1/admin/dashboard'),
  );
  const m = metrics.data ?? {};
  const n = (key: string) => m[key] ?? 0;
  const todo: readonly [string, number, string, Href][] = [
    [
      say(locale, 'Boutiques à valider', 'متاجر بانتظار التحقق', 'Shops to approve'),
      n('pendingSellers'),
      'storefront-outline',
      '/admin-shops',
    ],
    [
      say(locale, 'Commandes en retard (+6 h)', 'طلبات متأخرة (+6 سا)', 'Late orders (6 h+)'),
      n('lateOrders'),
      'time-outline',
      '/admin-orders?view=late',
    ],
    [
      say(locale, 'Signalements ouverts', 'بلاغات مفتوحة', 'Open reports'),
      n('openReports'),
      'flag-outline',
      '/admin-reports',
    ],
    [
      say(locale, 'Litiges escaladés', 'نزاعات مصعّدة', 'Escalated cases'),
      n('openEscalations'),
      'chatbubbles-outline',
      '/admin-more',
    ],
    [
      say(locale, 'Notifications bloquées', 'إشعارات عالقة', 'Stuck notifications'),
      n('stuckNotifications'),
      'notifications-off-outline',
      '/admin-more',
    ],
  ];
  const figures: readonly [string, string][] = [
    [say(locale, 'Commandes 24 h', 'طلبات 24 سا', 'Orders 24 h'), String(n('orders24h'))],
    [say(locale, 'Commandes 7 j', 'طلبات 7 أيام', 'Orders 7 d'), String(n('orders7d'))],
    [say(locale, 'En cours', 'قيد التنفيذ', 'Open'), String(n('openOrders'))],
    [
      say(locale, 'Livré 30 j', 'المسلّم 30 يوماً', 'Delivered 30 d'),
      formatMoney(n('deliveredValue30dMinor'), locale),
    ],
    [
      say(locale, 'Échecs 30 j', 'إخفاقات 30 يوماً', 'Failed 30 d'),
      String(n('failedDeliveries30d')),
    ],
    [say(locale, 'Boutiques actives', 'متاجر نشطة', 'Active shops'), String(n('activeSellers'))],
    [say(locale, 'Clients', 'العملاء', 'Customers'), String(n('customers'))],
    [
      say(locale, 'Produits à valider', 'منتجات للمراجعة', 'Products to review'),
      String(n('pendingProducts') + n('pendingOffers')),
    ],
  ];
  return (
    <Screen refreshing={metrics.loading} onRefresh={() => void metrics.reload()}>
      <LoadState
        loading={metrics.loading && !metrics.data}
        error={metrics.data ? undefined : metrics.error}
        onRetry={() => void metrics.reload()}
      />
      {metrics.data ? (
        <>
          <Text style={text.heading}>{say(locale, 'À traiter', 'للمعالجة', 'To do')}</Text>
          <View style={styles.list}>
            {todo.map(([label, count, icon, href]) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                onPress={() => router.navigate(href)}
                style={styles.row}
              >
                <Ionicons
                  name={icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={colors.primary}
                />
                <Text style={[text.body, styles.grow]}>{label}</Text>
                <Text style={[styles.count, count > 0 && styles.countOn]}>{count}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={text.heading}>{say(locale, 'Chiffres', 'الأرقام', 'Figures')}</Text>
          <View style={styles.grid}>
            {figures.map(([label, value]) => (
              <View key={label} style={styles.tile}>
                <Text style={styles.value}>{value}</Text>
                <Text style={text.muted}>{label}</Text>
              </View>
            ))}
          </View>
          <Notice>
            {say(
              locale,
              'Les autres outils (catégories, facturation, équipe, livraison) restent sur le site Seller Center.',
              'باقي الأدوات (الفئات، الفوترة، الفريق، التوصيل) في موقع Seller Center.',
              'Other tools (categories, billing, team, delivery) stay on the Seller Center website.',
            )}
          </Notice>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    backgroundColor: colors.card,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  grow: { flex: 1 },
  count: { fontSize: 17, fontWeight: '800', color: colors.muted },
  countOn: { color: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 4,
  },
  value: { fontSize: 22, fontWeight: '800', color: colors.ink },
});
