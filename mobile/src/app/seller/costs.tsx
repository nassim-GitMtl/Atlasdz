import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
  text,
} from '@/components/ui';
import { changedCosts, marginPercent } from '@/lib/accounts';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars, withVariant } from '@/lib/collections';
import { formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { OfferCost } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Prix d'achat » (owner, 2026-12-24): what each product costs the shop, and what is left. */
export default function CostsScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const list = useRequest('seller-costs', () =>
    session.request<{ items: OfferCost[] }>('/api/v1/seller/accounts/costs'),
  );
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const changed = changedCosts(items, typed, parseDinars);
  const missing = items.filter((item) => item.costMinor === null).length;

  async function save() {
    if (!changed || changed.length === 0) return;
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/accounts/costs', { body: { items: changed } });
      await list.reload();
      setTyped({});
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      refreshing={list.loading && !!list.data}
      onRefresh={() => void list.reload()}
      footer={
        items.length > 0 ? (
          <SaveBar>
            {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
            <Button
              label={say(locale, ['Enregistrer', 'حفظ', 'Save'])}
              busy={busy}
              saved={changed !== null && changed.length === 0}
              disabled={changed === null}
              why={
                changed === null
                  ? say(locale, [
                      'Un prix n’est pas un nombre.',
                      'أحد الأسعار ليس رقمًا.',
                      'One price is not a number.',
                    ])
                  : null
              }
              onPress={() => void save()}
            />
          </SaveBar>
        ) : undefined
      }
    >
      <ScreenHeader
        subtitle={say(locale, [
          'Ce que chaque article vous coûte. Vous seul voyez ces prix, jamais les clients.',
          'كم يكلفك كل منتج. أنت وحدك ترى هذه الأسعار، وليس الزبائن أبدًا.',
          'What each item costs you. Only you see these prices, never customers.',
        ])}
      >
        {missing > 0 ? (
          <Badge
            label={say(locale, [
              `${missing} sans prix d’achat`,
              `${missing} دون سعر شراء`,
              `${missing} without a purchase price`,
            ])}
            tone="wait"
          />
        ) : null}
      </ScreenHeader>
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void list.reload()}
      />
      {list.data && items.length === 0 ? (
        <Empty
          icon="pricetags-outline"
          text={say(locale, ['Aucun produit.', 'لا توجد منتجات.', 'No products.'])}
        />
      ) : null}
      {items.map((item) => {
        const raw =
          typed[item.offerId] ?? (item.costMinor === null ? '' : dinarsText(item.costMinor));
        const cost = raw.trim() === '' ? null : parseDinars(raw);
        const left = cost === null ? null : item.priceMinor - cost;
        const margin = left === null ? null : marginPercent(left, item.priceMinor);
        const name = withVariant(localized(item.title, locale), item.variantLabel);
        return (
          <Card key={item.offerId}>
            <Text style={text.heading} numberOfLines={2}>
              {name}
            </Text>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text style={text.muted}>
                  {say(locale, ['Prix de vente', 'سعر البيع', 'Selling price'])}
                </Text>
                <Text style={styles.price}>{formatMoney(item.priceMinor, locale)}</Text>
              </View>
              <View style={styles.grow}>
                <Field
                  label={say(locale, [
                    'Prix d’achat (DA)',
                    'سعر الشراء (دج)',
                    'Purchase price (DA)',
                  ])}
                  value={raw}
                  onChangeText={(value) => setTyped({ ...typed, [item.offerId]: value })}
                  keyboardType="decimal-pad"
                  error={raw.trim() !== '' && cost === null}
                />
              </View>
            </View>
            {left !== null ? (
              <Text style={[styles.left, left < 0 && styles.loss]}>
                {left < 0
                  ? say(locale, [
                      `Vendu à perte : ${formatMoney(left, locale)} par pièce`,
                      `بيع بخسارة: ${formatMoney(left, locale)} للقطعة`,
                      `Sold at a loss: ${formatMoney(left, locale)} each`,
                    ])
                  : say(locale, [
                      `Il vous reste ${formatMoney(left, locale)} par pièce (${margin ?? 0} %)`,
                      `يبقى لك ${formatMoney(left, locale)} للقطعة (${margin ?? 0}%)`,
                      `You keep ${formatMoney(left, locale)} each (${margin ?? 0}%)`,
                    ])}
              </Text>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  grow: { flex: 1, gap: 4 },
  price: { fontSize: 18, lineHeight: 26, fontWeight: '700', color: colors.ink },
  left: { fontSize: 14, fontWeight: '700', color: colors.success },
  loss: { color: colors.danger },
});
