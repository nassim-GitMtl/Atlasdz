import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { text } from '@/components/ui';
import { api } from '@/lib/api';
import { fill, formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors, radius } from '@/lib/theme';
import type { DeliveryOption } from '../../../packages/contracts/src/couriers';

type Desk = {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly communeName: string | null;
  readonly inCommune: boolean;
};

/** One shop's way of delivering: its own delivery, or one of Atlas DZ's couriers. */
export type ParcelChoice =
  | { readonly kind: 'SHOP' }
  | { readonly kind: 'COURIER'; readonly option: DeliveryOption; readonly deskId: string | null };

const key = (option: DeliveryOption) => `${option.accountId}|${option.mode}`;
/** The default courier option: the cheapest home delivery, else the first (an office). */
const fallback = (all: readonly DeliveryOption[]) => all.find((o) => o.mode === 'HOME') ?? all[0];
/** A courier's offices near the customer's commune. */
const fetchDesks = (accountId: string, destinationId: string) =>
  api<{ items: Desk[] }>(
    `/api/v1/catalog/delivery/desks?${new URLSearchParams({ accountId, destinationId })}`,
  ).then((data) => data.items);

/**
 * Checkout (approved canvas MoS7GT6tssXtYbMmMePeVo): for each shop's parcel, the shop's own
 * delivery (where it delivers) and every Atlas DZ courier that reaches the commune, with its
 * final price; the cheapest is marked; an office choice lists that courier's offices.
 */
export function CourierPicker({
  sellers,
  destinationId,
  shopFee,
  onChange,
}: {
  readonly sellers: readonly { readonly id: string; readonly name: string }[];
  readonly destinationId: string;
  readonly shopFee: (sellerId: string) => number | null;
  readonly onChange: (choices: Readonly<Record<string, ParcelChoice>>) => void;
}) {
  const { t, locale } = useI18n();
  const c = t.couriers;
  const [options, setOptions] = useState<Record<string, DeliveryOption[]> | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [desks, setDesks] = useState<Record<string, Desk[] | 'loading' | 'error'>>({});
  const [deskOf, setDeskOf] = useState<Record<string, string>>({});
  const sellerKey = sellers.map((s) => s.id).join(',');

  useEffect(() => {
    if (!destinationId || !sellerKey) return;
    let alive = true;
    const query = new URLSearchParams({ destinationId, sellerIds: sellerKey });
    api<{ sellers: Record<string, DeliveryOption[]> }>(`/api/v1/catalog/delivery/options?${query}`)
      .then((data) => {
        if (!alive) return;
        setOptions(data.sellers);
        setPicked({});
        setDeskOf({});
        // An office as the default (nothing else offered): its offices are listed at once.
        for (const [sellerId, all] of Object.entries(data.sellers)) {
          const first = fallback(all);
          if (first?.mode !== 'DESK') continue;
          const id = first.accountId;
          setDesks((known) => ({ ...known, [id]: 'loading' }));
          fetchDesks(id, destinationId)
            .then((items) => {
              if (!alive) return;
              setDesks((known) => ({ ...known, [id]: items }));
              const desk = items[0];
              if (desk)
                setDeskOf((known) => ({ ...known, [sellerId]: known[sellerId] ?? desk.id }));
            })
            .catch(() => alive && setDesks((known) => ({ ...known, [id]: 'error' })));
        }
      })
      .catch(() => alive && setOptions(null));
    return () => {
      alive = false;
    };
  }, [destinationId, sellerKey]);

  const list = (sellerId: string) => options?.[sellerId] ?? [];
  // Default: the shop's own delivery where it delivers, else the cheapest home delivery (an
  // office only when nothing else is offered: its offices load with the options).
  const current = (sellerId: string) => {
    const first = fallback(list(sellerId));
    return picked[sellerId] ?? (shopFee(sellerId) !== null || !first ? 'SHOP' : key(first));
  };
  const choices: Record<string, ParcelChoice> = {};
  for (const seller of sellers) {
    const option = list(seller.id).find((o) => key(o) === current(seller.id));
    choices[seller.id] = option
      ? {
          kind: 'COURIER',
          option,
          deskId: option.mode === 'DESK' ? (deskOf[seller.id] ?? null) : null,
        }
      : { kind: 'SHOP' };
  }
  const signature = JSON.stringify(choices);
  useEffect(() => {
    onChange(JSON.parse(signature) as Record<string, ParcelChoice>);
  }, [signature, onChange]);

  const loadDesks = (sellerId: string, option: DeliveryOption) => {
    const id = option.accountId;
    if (desks[id] && desks[id] !== 'error') return;
    setDesks((all) => ({ ...all, [id]: 'loading' }));
    fetchDesks(id, destinationId)
      .then((items) => {
        setDesks((all) => ({ ...all, [id]: items }));
        const first = items[0];
        if (first) setDeskOf((all) => ({ ...all, [sellerId]: all[sellerId] ?? first.id }));
      })
      .catch(() => setDesks((all) => ({ ...all, [id]: 'error' })));
  };

  if (!options || sellers.every((seller) => list(seller.id).length === 0)) return null;

  const Row = ({
    selected,
    onPress,
    name,
    detail,
    price,
    badge,
  }: {
    selected: boolean;
    onPress: () => void;
    name: string;
    detail?: string;
    price: string;
    badge?: string;
  }) => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.row, selected && styles.rowOn]}
    >
      <View style={[styles.radio, selected && styles.radioOn]} />
      <View style={styles.body}>
        <View style={styles.nameLine}>
          <Text style={styles.name}>{name}</Text>
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        </View>
        {detail ? <Text style={text.muted}>{detail}</Text> : null}
      </View>
      <Text style={styles.price}>{price}</Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      {sellers.map((seller) => {
        const own = shopFee(seller.id);
        const couriers = list(seller.id);
        const value = current(seller.id);
        const cheapest = couriers[0];
        const chosen = choices[seller.id];
        const desksFor =
          chosen?.kind === 'COURIER' && chosen.option.mode === 'DESK'
            ? desks[chosen.option.accountId]
            : undefined;
        return (
          <View key={seller.id} accessibilityRole="radiogroup" style={styles.parcel}>
            <Text style={text.muted}>{fill(c.parcel, { shop: seller.name })}</Text>
            {own !== null ? (
              <Row
                selected={value === 'SHOP'}
                onPress={() => setPicked((all) => ({ ...all, [seller.id]: 'SHOP' }))}
                name={c.shop}
                price={formatMoney(own, locale)}
              />
            ) : null}
            {couriers.map((option) => (
              <Row
                key={key(option)}
                selected={value === key(option)}
                onPress={() => {
                  setPicked((all) => ({ ...all, [seller.id]: key(option) }));
                  if (option.mode === 'DESK') loadDesks(seller.id, option);
                }}
                name={option.courier}
                detail={option.mode === 'DESK' ? c.desk : c.home}
                price={formatMoney(option.priceMinor, locale)}
                {...(cheapest && key(cheapest) === key(option) && couriers.length > 1
                  ? { badge: c.cheapest }
                  : {})}
              />
            ))}
            {chosen?.kind === 'COURIER' && chosen.option.mode === 'DESK' ? (
              <View style={styles.desks}>
                <Text style={styles.name}>{c.office}</Text>
                {desksFor === undefined || desksFor === 'loading' ? (
                  <Text style={text.muted}>{c.loadingOffices}</Text>
                ) : desksFor === 'error' || desksFor.length === 0 ? (
                  <Text style={styles.error}>{c.noOffice}</Text>
                ) : (
                  desksFor.map((desk) => (
                    <Row
                      key={desk.id}
                      selected={deskOf[seller.id] === desk.id}
                      onPress={() => setDeskOf((all) => ({ ...all, [seller.id]: desk.id }))}
                      name={desk.name}
                      detail={[desk.address, desk.inCommune ? null : desk.communeName]
                        .filter(Boolean)
                        .join(' · ')}
                      price=""
                    />
                  ))
                )}
              </View>
            ) : null}
          </View>
        );
      })}
      <Text style={styles.note}>{c.note}</Text>
    </View>
  );
}

/** The choices to send with the quote (offices without a chosen desk are left out). */
export function courierChoicesOf(choices: Readonly<Record<string, ParcelChoice>>) {
  return Object.entries(choices).flatMap(([sellerId, choice]) =>
    choice.kind === 'COURIER' && (choice.option.mode === 'HOME' || choice.deskId !== null)
      ? [
          {
            sellerId,
            accountId: choice.option.accountId,
            mode: choice.option.mode,
            ...(choice.deskId ? { deskId: choice.deskId } : {}),
          },
        ]
      : [],
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  parcel: { gap: 8 },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
    backgroundColor: colors.card,
  },
  rowOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.soft },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border },
  radioOn: { borderColor: colors.primary, borderWidth: 6 },
  body: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
    backgroundColor: colors.successSoft,
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  price: { fontSize: 15, fontWeight: '800', color: colors.ink },
  desks: { gap: 8, paddingStart: 8 },
  error: { color: colors.danger, fontSize: 14 },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted },
});
