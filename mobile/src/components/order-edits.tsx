import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { text } from '@/components/ui';
import { withPack, withVariant } from '@/lib/collections';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { SellerOrder } from '@/lib/types';

type Item =
  | SellerOrder['snapshot']['items'][number]
  | NonNullable<SellerOrder['edits']>[number]['previousItems'][number];

const key = (item: Item) => `${item.offerId}:${item.packSize ?? 1}:${item.variantLabel ?? ''}`;

/** What the shop changed in its last edit (owner, 2026-12-22): lines added or removed, totals. */
export function OrderEdits({ order }: { readonly order: SellerOrder }) {
  const { t, locale } = useI18n();
  const last = order.edits?.at(-1);
  if (!last) return null;
  const before = new Map(last.previousItems.map((item) => [key(item), item]));
  const now = new Map(order.snapshot.items.map((item) => [key(item), item]));
  const changed: { item: Item; label: string; quantity: string }[] = [];
  for (const [k, item] of now) {
    const old = before.get(k);
    if (!old) changed.push({ item, label: t.order.editedAdded, quantity: `×${item.quantity}` });
    else if (old.quantity !== item.quantity)
      changed.push({
        item,
        label: t.order.editedQuantity,
        quantity: `×${old.quantity} → ×${item.quantity}`,
      });
  }
  for (const [k, item] of before)
    if (!now.has(k))
      changed.push({ item, label: t.order.editedRemoved, quantity: `×${item.quantity}` });
  return (
    <View style={styles.box}>
      <Text style={styles.badge}>{t.order.editedBadge}</Text>
      <Text style={text.body}>
        {fill(t.order.editedBy, {
          seller: order.snapshot.sellerName,
          date: formatDate(last.editedAt, locale),
          reason: t.order.editReasons[last.reason],
        })}
      </Text>
      {changed.map(({ item, label, quantity }) => (
        <Text key={`${label}:${key(item)}`} style={text.body}>
          <Text style={styles.tag}>{label}</Text>{' '}
          {withPack(
            withVariant(localized(item.title, locale), item.variantLabel),
            item.packSize,
            locale,
          )}{' '}
          {quantity}
        </Text>
      ))}
      {last.previousTotalMinor !== last.totalMinor ? (
        <Text style={text.muted}>
          {fill(t.order.editedBefore, {
            before: formatMoney(last.previousTotalMinor, locale),
            after: formatMoney(last.totalMinor, locale),
          })}
        </Text>
      ) : null}
      <Text style={text.muted}>{t.order.editedHint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 4,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#f0c36d',
    backgroundColor: '#fff8e6',
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#b45309',
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  tag: { fontWeight: '700' },
});
