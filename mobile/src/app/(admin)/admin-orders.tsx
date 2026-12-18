import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  LoadState,
  Segmented,
  Screen,
  text,
} from '@/components/ui';
import { orderRef, orderStatus, say, type AdminOrderRow } from '@/lib/admin';
import { formatDate, formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { useRequest } from '@/lib/use-request';

type View_ = 'all' | 'open' | 'late' | 'failed' | 'closed';
const VIEWS: readonly View_[] = ['all', 'open', 'late', 'failed', 'closed'];

/** Every order across shops, read-only (the website's orders desk). */
export default function AdminOrders() {
  const { locale } = useI18n();
  const session = useSession();
  const asked = useLocalSearchParams<{ view?: string }>().view;
  const [view, setView] = useState<View_>(
    VIEWS.includes(asked as View_) ? (asked as View_) : 'all',
  );
  // Opened again from the summary with another view: follow it.
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (VIEWS.includes(asked as View_)) setView(asked as View_);
  }
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [more, setMore] = useState<readonly AdminOrderRow[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const query = (after?: string) => {
    const params = new URLSearchParams();
    if (view !== 'all') params.set('view', view);
    if (q) params.set('q', q);
    if (after) params.set('cursor', after);
    const text = params.toString();
    return `/api/v1/admin/orders${text ? `?${text}` : ''}`;
  };
  const page = useRequest(`admin-orders:${view}:${q}`, () =>
    session.request<{ items: AdminOrderRow[]; nextCursor: string | null }>(query()),
  );
  const rows = [...(page.data?.items ?? []), ...more];
  const next = cursor === undefined ? (page.data?.nextCursor ?? null) : cursor;
  const reset = () => {
    setMore([]);
    setCursor(undefined);
  };
  const names: Record<View_, string> = {
    all: say(locale, 'Toutes', 'الكل', 'All'),
    open: say(locale, 'En cours', 'جارية', 'Open'),
    late: say(locale, 'En retard', 'متأخرة', 'Late'),
    failed: say(locale, 'Échecs', 'إخفاقات', 'Failed'),
    closed: say(locale, 'Fermées', 'مغلقة', 'Closed'),
  };

  async function loadMore() {
    if (!next) return;
    const extra = await session.request<{ items: AdminOrderRow[]; nextCursor: string | null }>(
      query(next),
    );
    setMore((list) => [...list, ...extra.items]);
    setCursor(extra.nextCursor);
  }

  return (
    <Screen
      refreshing={page.loading}
      onRefresh={() => {
        reset();
        void page.reload();
      }}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Segmented
          options={VIEWS.map((item) => [item, names[item]] as const)}
          value={view}
          onChange={(item) => {
            reset();
            setView(item);
          }}
        />
      </ScrollView>
      <Field
        label={say(
          locale,
          'Rechercher (réf., boutique, client, téléphone)',
          'بحث (المرجع، المتجر، العميل، الهاتف)',
          'Search (ref., shop, buyer, phone)',
        )}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={() => {
          reset();
          setQ(typed.trim());
        }}
        returnKeyType="search"
        autoCapitalize="none"
      />
      <LoadState
        loading={page.loading && !page.data}
        error={page.data ? undefined : page.error}
        onRetry={() => void page.reload()}
      />
      {page.data && rows.length === 0 ? (
        <Empty
          icon="receipt-outline"
          text={say(locale, 'Aucune commande.', 'لا توجد طلبات.', 'No orders.')}
        />
      ) : null}
      {rows.map((row) => (
        <Card key={row.sellerOrderId}>
          <View style={styles.top}>
            <Text style={text.heading}>{orderRef(row.sellerOrderId)}</Text>
            <Text style={text.price}>{formatMoney(row.totalMinor, locale)}</Text>
          </View>
          <View style={styles.badges}>
            <Badge label={orderStatus(row.status, locale)} tone={row.late ? 'bad' : 'neutral'} />
            {row.late ? <Badge label={names.late} tone="bad" /> : null}
            {!row.live ? <Badge label="Test" tone="wait" /> : null}
          </View>
          <Text style={text.body}>{row.seller.name}</Text>
          <Text style={text.muted}>
            {[row.buyer.name, row.buyer.phone, row.buyer.email].filter(Boolean).join(' · ')}
          </Text>
          <Text style={text.muted}>{formatDate(row.createdAt, locale, true)}</Text>
        </Card>
      ))}
      {next ? (
        <Button
          label={say(locale, 'Voir plus', 'عرض المزيد', 'Show more')}
          variant="secondary"
          onPress={() => void loadMore()}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
