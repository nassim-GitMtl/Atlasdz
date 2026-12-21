import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import {
  Button,
  Card,
  Checkbox,
  Field,
  LoadState,
  Notice,
  Screen,
  Segmented,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars, withPack, withVariant } from '@/lib/collections';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { askedDeposit, preorderTab } from '@/lib/preorder';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors, gap } from '@/lib/theme';
import type { SellerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type Tab = 'ACCEPT' | 'IMPORT' | 'ARRIVED';
const pieces = (orders: readonly SellerOrder[]) =>
  orders.reduce(
    (sum, order) =>
      sum +
      order.snapshot.items.reduce((count, item) => count + item.quantity * (item.packSize ?? 1), 0),
    0,
  );
const deposits = (orders: readonly SellerOrder[]) =>
  orders.reduce((sum, order) => sum + (order.preorderImport?.depositMinor ?? 0), 0);

/**
 * Précommandes (owner, 2026-12-20, mockups approved): accept with the deposit received, the
 * import list grouped by product (bought, arrived in Algeria), then send like any order.
 */
export default function SellerPreordersScreen() {
  const { t } = useI18n();
  const session = useSession();
  const list = useRequest('seller-preorders', () =>
    session.request<{ items: SellerOrder[] }>('/api/v1/seller/preorders'),
  );
  const [tab, setTab] = useState<Tab>('ACCEPT');
  const reload = list.reload;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const items = list.data?.items ?? [];
  const inTab = (which: Tab) => items.filter((order) => preorderTab(order) === which);
  const shown = inTab(tab);
  // The import list, one group per product (and option).
  const groups = new Map<
    string,
    { title: SellerOrder['snapshot']['items'][number]; orders: SellerOrder[] }
  >();
  if (tab === 'IMPORT')
    for (const order of shown) {
      const first = order.snapshot.items[0];
      if (!first) continue;
      const group = groups.get(first.offerId) ?? { title: first, orders: [] };
      group.orders.push(order);
      groups.set(first.offerId, group);
    }

  return (
    <Screen refreshing={list.loading && !!list.data} onRefresh={() => void reload()}>
      <Text style={text.muted}>{t.seller.preorderIntro}</Text>
      <Segmented
        options={[
          ['ACCEPT', `${t.seller.tabAccept} ${inTab('ACCEPT').length}`],
          ['IMPORT', `${t.seller.tabImport} ${inTab('IMPORT').length}`],
          ['ARRIVED', `${t.seller.tabArrived} ${inTab('ARRIVED').length}`],
        ]}
        value={tab}
        onChange={setTab}
      />
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void reload()}
      />
      {list.data && shown.length === 0 ? (
        <Card>
          <Text style={text.muted}>{t.seller.preordersEmpty}</Text>
        </Card>
      ) : null}
      {tab === 'ACCEPT'
        ? shown.map((order) => (
            <AcceptCard key={`${order.id}:${order.version}`} order={order} onDone={reload} />
          ))
        : tab === 'IMPORT'
          ? [...groups.entries()].map(([key, group]) => (
              <ImportGroup key={key} item={group.title} orders={group.orders} onDone={reload} />
            ))
          : shown.map((order) => <ArrivedCard key={order.id} order={order} />)}
    </Screen>
  );
}

function OrderHead({ order, line }: { readonly order: SellerOrder; readonly line: string }) {
  const { locale } = useI18n();
  return (
    <>
      <Pressable accessibilityRole="link" onPress={() => router.push(`/seller/order/${order.id}`)}>
        <Text style={text.heading}>
          #{order.id.slice(0, 8)} {order.deliveryContact?.recipientName ?? ''}
        </Text>
      </Pressable>
      <Text style={text.muted}>{line}</Text>
      {order.snapshot.items.map((item) => (
        <Text key={`${item.offerId}:${item.variantLabel ?? ''}`}>
          {withPack(
            withVariant(localized(item.title, locale), item.variantLabel),
            item.packSize,
            locale,
          )}{' '}
          × {item.quantity}
        </Text>
      ))}
    </>
  );
}

function AcceptCard({
  order,
  onDone,
}: {
  readonly order: SellerOrder;
  readonly onDone: () => unknown;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const asked = askedDeposit(order);
  const percent = order.snapshot.items.find((item) => item.preorder?.depositPercent)?.preorder
    ?.depositPercent;
  const [deposit, setDeposit] = useState(asked === null ? '' : dinarsText(asked));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const depositMinor = parseDinars(deposit);
  const valid = depositMinor !== null && depositMinor >= 100;

  async function accept() {
    if (!valid) return;
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/orders/${order.id}/transition`, {
        body: { action: 'ACCEPT', expectedVersion: order.version, depositMinor },
      });
      await onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <OrderHead
        order={order}
        line={fill(t.seller.answerBy, { date: formatDate(order.acceptanceDeadline, locale, true) })}
      />
      <Text style={styles.total}>
        {formatMoney(order.snapshot.totalMinor, locale)}
        {percent ? ` · ${fill(t.seller.askedPercent, { n: percent })}` : ''}
      </Text>
      <Field
        label={t.seller.depositReceived}
        value={deposit}
        onChangeText={setDeposit}
        keyboardType="decimal-pad"
        error={deposit !== '' && !valid}
        hint={
          asked === null
            ? t.seller.depositHintFree
            : fill(t.seller.depositHint, { amount: formatMoney(asked, locale) })
        }
      />
      {valid ? (
        <Text style={text.muted}>
          {fill(t.seller.leftToCollect, {
            amount: formatMoney(Math.max(0, order.snapshot.totalMinor - depositMinor), locale),
          })}
        </Text>
      ) : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={t.seller.acceptWithDeposit}
        busy={busy}
        disabled={!valid}
        onPress={() => void accept()}
      />
      {order.deliveryContact?.phone ? (
        <Button
          label={t.seller.call}
          variant="secondary"
          onPress={() => void Linking.openURL(`tel:${order.deliveryContact?.phone ?? ''}`)}
        />
      ) : null}
      <Button
        label={t.seller.refuseMore}
        variant="secondary"
        onPress={() => router.push(`/seller/order/${order.id}`)}
      />
    </Card>
  );
}

function ImportGroup({
  item,
  orders,
  onDone,
}: {
  readonly item: SellerOrder['snapshot']['items'][number];
  readonly orders: readonly SellerOrder[];
  readonly onDone: () => unknown;
}) {
  const { t, locale } = useI18n();
  const toBuy = orders.filter((order) => order.preorderImport?.stage !== 'BOUGHT');
  const bought = orders.filter((order) => order.preorderImport?.stage === 'BOUGHT');
  return (
    <Card>
      <Text style={text.heading}>
        {withPack(
          withVariant(localized(item.title, locale), item.variantLabel),
          item.packSize,
          locale,
        )}
      </Text>
      <Text style={text.muted}>
        {fill(t.seller.groupLine, {
          n: orders.length,
          amount: formatMoney(deposits(orders), locale),
        })}
      </Text>
      {toBuy.length > 0 ? (
        <StageStep
          heading={fill(t.seller.toBuy, { n: pieces(toBuy) })}
          orders={toBuy}
          next="BOUGHT"
          button={t.seller.markBought}
          onDone={onDone}
        />
      ) : null}
      {bought.length > 0 ? (
        <StageStep
          heading={fill(t.seller.bought, { n: pieces(bought) })}
          orders={bought}
          next="ARRIVED"
          button={t.seller.markArrived}
          onDone={onDone}
        />
      ) : null}
    </Card>
  );
}

function StageStep({
  heading,
  orders,
  next,
  button,
  onDone,
}: {
  readonly heading: string;
  readonly orders: readonly SellerOrder[];
  readonly next: 'BOUGHT' | 'ARRIVED';
  readonly button: string;
  readonly onDone: () => unknown;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [picked, setPicked] = useState<readonly string[]>(() => orders.map((order) => order.id));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const toggle = (id: string) =>
    setPicked((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));

  async function move() {
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/preorders/stage', {
        body: { sellerOrderIds: picked, stage: next },
      });
      await onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.step}>
      <Text style={styles.stepHeading}>{heading}</Text>
      {orders.map((order) => (
        <Checkbox
          key={order.id}
          checked={picked.includes(order.id)}
          label={`#${order.id.slice(0, 8)} ${order.deliveryContact?.recipientName ?? ''} · ${order.snapshot.items.reduce((n, line) => n + line.quantity * (line.packSize ?? 1), 0)} · ${fill(t.seller.depositLine, { amount: formatMoney(order.preorderImport?.depositMinor ?? 0, locale) })}`}
          onToggle={() => toggle(order.id)}
        />
      ))}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={button}
        variant="secondary"
        busy={busy}
        disabled={picked.length === 0}
        onPress={() => void move()}
      />
    </View>
  );
}

function ArrivedCard({ order }: { readonly order: SellerOrder }) {
  const { t, locale } = useI18n();
  const deposit = order.preorderImport?.depositMinor ?? 0;
  return (
    <Card>
      <OrderHead
        order={order}
        line={fill(t.seller.arrivedOn, {
          date: formatDate(order.preorderImport?.arrivedAt ?? order.createdAt, locale),
        })}
      />
      <Text style={styles.total}>
        {formatMoney(order.snapshot.totalMinor, locale)} ·{' '}
        {fill(t.seller.depositLine, { amount: formatMoney(deposit, locale) })}
      </Text>
      <Text style={styles.collect}>
        {fill(t.seller.toCollect, {
          amount: formatMoney(Math.max(0, order.snapshot.totalMinor - deposit), locale),
        })}
      </Text>
      <Button
        label={t.seller.sendAsOrder}
        onPress={() => router.push(`/seller/order/${order.id}`)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  total: { fontWeight: '700', color: colors.ink },
  collect: { fontWeight: '700', color: colors.olive },
  step: {
    gap: gap / 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingTop: gap / 2,
  },
  stepHeading: { fontWeight: '700', color: colors.ink },
});
