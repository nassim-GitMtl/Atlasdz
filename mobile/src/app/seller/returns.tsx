import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ReturnCard } from '@/components/return-card';
import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Empty,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  Segmented,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars } from '@/lib/collections';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { ParcelReturn, ParcelReturnList, ReturnView } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Retours » (owner, 2026-12-24): parcels coming back to the shop, so that none is lost. */
export default function ReturnsScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const [view, setView] = useState<ReturnView>('RETURNING');
  const list = useRequest(`seller-returns:${view}`, () =>
    session.request<ParcelReturnList>(`/api/v1/seller/returns?view=${view}`),
  );
  const { reload } = list;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const totals = list.data?.totals;
  const tab = (label: string, count: number | undefined) => `${label}${count ? ` ${count}` : ''}`;
  return (
    <Screen refreshing={list.loading && !!list.data} onRefresh={() => void reload()}>
      <ScreenHeader
        subtitle={say(locale, [
          'Les colis non livrés qui reviennent chez vous : récupérez-les, puis ils reviennent en stock.',
          'الطرود غير المسلّمة العائدة إليك: استرجعها ثم تعود إلى المخزون.',
          'Undelivered parcels coming back to you: collect them and they go back in stock.',
        ])}
      >
        {totals && totals.fees30dMinor > 0 ? (
          <Badge
            label={say(locale, [
              `Frais de retour (30 j) : ${formatMoney(totals.fees30dMinor, locale)}`,
              `مصاريف الإرجاع (30 يومًا): ${formatMoney(totals.fees30dMinor, locale)}`,
              `Return fees (30 d): ${formatMoney(totals.fees30dMinor, locale)}`,
            ])}
            tone="wait"
          />
        ) : null}
      </ScreenHeader>
      <Segmented<ReturnView>
        options={[
          [
            'RETURNING',
            tab(say(locale, ['À récupérer', 'للاسترجاع', 'To collect']), totals?.returning),
          ],
          ['RECEIVED', tab(say(locale, ['Récupérés', 'مسترجعة', 'Collected']), totals?.received)],
          ['LOST', tab(say(locale, ['Perdus', 'مفقودة', 'Lost']), totals?.lost)],
        ]}
        value={view}
        onChange={setView}
      />
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void reload()}
      />
      {list.data && list.data.items.length === 0 ? (
        <Empty
          icon="cube-outline"
          text={say(locale, ['Aucun colis ici.', 'لا توجد طرود هنا.', 'No parcel here.'])}
        />
      ) : null}
      {view === 'RETURNING' && list.data && list.data.items.length > 1 ? (
        <CollectSeveral items={list.data.items} onDone={reload} />
      ) : null}
      {list.data?.items.map((item) => (
        <ReturnCard key={item.sellerOrderId} value={item} onDone={reload} link />
      ))}
    </Screen>
  );
}

/** Several parcels collected at the carrier's office at once: ticked, one fee, back in stock. */
function CollectSeveral({
  items,
  onDone,
}: {
  readonly items: readonly ParcelReturn[];
  readonly onDone: () => unknown;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [fee, setFee] = useState(() => {
    const last = items.find((item) => item.suggestedFeeMinor !== null)?.suggestedFeeMinor;
    return last == null ? '' : dinarsText(last);
  });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const feeMinor = parseDinars(fee);
  const chosen = items.filter((item) => picked.includes(item.sellerOrderId));

  async function collect() {
    if (feeMinor === null) return;
    setBusy(true);
    setFailure(null);
    try {
      // One by one: a refused parcel never hides those already back in stock.
      for (const item of chosen)
        await session.request(`/api/v1/seller/returns/${item.sellerOrderId}/receive`, {
          body: {
            items: item.items.map((line) => ({ offerId: line.offerId, restocked: line.sent })),
            feeMinor,
          },
        });
      setPicked([]);
      setOpen(false);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
      await onDone();
    }
  }

  if (!open)
    return (
      <Button
        label={say(locale, [
          'Récupérer plusieurs colis',
          'استرجاع عدة طرود',
          'Collect several parcels',
        ])}
        onPress={() => {
          setPicked(items.map((item) => item.sellerOrderId));
          setOpen(true);
        }}
      />
    );
  return (
    <Card>
      <Text style={text.heading}>
        {say(locale, [
          'Quels colis avez-vous récupérés ?',
          'أي طرود استرجعت؟',
          'Which parcels did you collect?',
        ])}
      </Text>
      <View style={styles.list}>
        {items.map((item) => (
          <Checkbox
            key={item.sellerOrderId}
            checked={picked.includes(item.sellerOrderId)}
            label={`#${item.sellerOrderId.slice(0, 8).toUpperCase()} ${item.customer ?? ''}${item.carrier ? ` · ${item.carrier}` : ''}`}
            onToggle={() =>
              setPicked((now) =>
                now.includes(item.sellerOrderId)
                  ? now.filter((id) => id !== item.sellerOrderId)
                  : [...now, item.sellerOrderId],
              )
            }
          />
        ))}
      </View>
      <Field
        label={say(locale, [
          'Frais de retour par colis (DA)',
          'مصاريف الإرجاع لكل طرد (دج)',
          'Return fee per parcel (DA)',
        ])}
        hint={
          feeMinor !== null && chosen.length > 0
            ? say(locale, [
                `Total : ${formatMoney(feeMinor * chosen.length, locale)}`,
                `المجموع: ${formatMoney(feeMinor * chosen.length, locale)}`,
                `Total: ${formatMoney(feeMinor * chosen.length, locale)}`,
              ])
            : say(locale, [
                'Écrivez 0 si vous n’avez rien payé.',
                'اكتب 0 إن لم تدفع شيئًا.',
                'Write 0 if you paid nothing.',
              ])
        }
        value={fee}
        onChangeText={setFee}
        keyboardType="decimal-pad"
      />
      <Text style={text.muted}>
        {say(locale, [
          'Tout revient en stock. Un article abîmé ? Traitez ce colis à part, plus bas.',
          'يعود كل شيء إلى المخزون. منتج تالف؟ عالج ذلك الطرد وحده أدناه.',
          'Everything goes back in stock. A damaged item? Handle that parcel on its own, below.',
        ])}
      </Text>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={say(locale, [
          `Récupérer et remettre en stock (${chosen.length})`,
          `استرجاع وإعادة إلى المخزون (${chosen.length})`,
          `Collect and restock (${chosen.length})`,
        ])}
        variant="strong"
        busy={busy}
        disabled={chosen.length === 0 || feeMinor === null}
        why={
          feeMinor === null
            ? say(locale, [
                'Indiquez les frais de retour.',
                'أدخل مصاريف الإرجاع.',
                'Enter the return fee.',
              ])
            : null
        }
        onPress={() => void collect()}
      />
      <Button label={t.common.cancel} variant="secondary" onPress={() => setOpen(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({ list: { gap: 2 } });
