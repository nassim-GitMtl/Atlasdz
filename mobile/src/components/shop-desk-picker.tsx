import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { deskNotice } from '@/lib/shop-desks';
import { colors } from '@/lib/theme';
import type { Locale, ShopDesks } from '@/lib/types';

/**
 * One shop's Yalidine offices for the customer's commune (livraison simple, approved mockup
 * 2026-12-22): a radio list; none in the commune → the wilaya's, with a notice. The shop's
 * state is reported up so the checkout can wait for a pick.
 */
export function ShopDeskPicker({
  sellerId,
  title,
  destinationId,
  commune,
  wilaya,
  locale,
  value,
  onChange,
  onLoaded,
}: {
  sellerId: string;
  /** The shop's name, shown when the order has several shops. */
  title: string | null;
  destinationId: string;
  commune: string;
  wilaya: string;
  locale: Locale;
  value: string | undefined;
  onChange: (deskId: string) => void;
  /** The list once read for this shop and commune (the parent keys it by both). */
  onLoaded: (desks: ShopDesks) => void;
}) {
  const key = `${sellerId}:${destinationId}`;
  const [read, setRead] = useState<{ key: string; desks: ShopDesks } | null>(null);
  const desks = read?.key === key ? read.desks : null;
  useEffect(() => {
    let live = true;
    api<ShopDesks>(
      `/api/v1/delivery/desks?sellerId=${encodeURIComponent(sellerId)}&destinationId=${encodeURIComponent(destinationId)}`,
    )
      .catch((): ShopDesks => ({ connected: false, scope: 'NONE', items: [] }))
      .then((found) => {
        if (!live) return;
        setRead({ key, desks: found });
        onLoaded(found);
      });
    return () => {
      live = false;
    };
    // onLoaded is a fresh callback each render; the list depends on the shop and commune only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, sellerId, destinationId]);

  if (!desks?.connected) return null;
  const notice = deskNotice(desks.scope, commune, wilaya, locale);
  return (
    <View style={styles.box}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {notice ? (
        <Text style={desks.scope === 'NONE' ? styles.none : styles.notice}>{notice}</Text>
      ) : null}
      <View accessibilityRole="radiogroup" style={styles.list}>
        {desks.items.map((desk) => {
          const on = desk.id === value;
          return (
            <Pressable
              key={desk.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(desk.id)}
              style={[styles.desk, on && styles.deskOn]}
            >
              <View style={[styles.ring, on && styles.ringOn]} />
              <View style={styles.deskText}>
                <Text style={styles.name}>{desk.name}</Text>
                <Text style={styles.address}>
                  {desk.address ? `${desk.communeName} · ${desk.address}` : desk.communeName}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink },
  notice: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.warning,
    backgroundColor: colors.warningSoft,
    borderRadius: 12,
    padding: 12,
  },
  none: { fontSize: 14, color: colors.muted },
  list: { gap: 8 },
  desk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  deskOn: { borderWidth: 2, borderColor: colors.primary },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border },
  ringOn: { borderWidth: 6, borderColor: colors.primary },
  deskText: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: colors.ink },
  address: { fontSize: 13, color: colors.muted },
});
