import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Stepper } from '@/components/stepper';
import { Text } from '@/components/text';
import { Badge, Button, Card, Field, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars, withVariant } from '@/lib/collections';
import { formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { damagedPieces, daysBack, FAILURE_LABELS } from '@/lib/returns';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { ParcelReturn } from '@/lib/types';

/**
 * A parcel the customer did not take (owner, 2026-12-24): the shop collects it, says what the
 * return cost, and the pieces in good condition go back in stock.
 */
export function ReturnCard({
  value,
  onDone,
  link = false,
}: {
  readonly value: ParcelReturn;
  readonly onDone: () => unknown;
  /** In the list: the order opens from its title. */
  readonly link?: boolean;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [step, setStep] = useState<'receive' | 'lost' | null>(null);
  const [good, setGood] = useState<Readonly<Record<string, number>>>({});
  // The last amount paid to this carrier is proposed.
  const [fee, setFee] = useState(
    value.suggestedFeeMinor === null ? '' : dinarsText(value.suggestedFeeMinor),
  );
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const days = daysBack(value.openedAt);
  const feeMinor = parseDinars(fee);
  const goodOf = (item: ParcelReturn['items'][number]) => good[item.offerId] ?? item.sent;
  const damaged = value.items.reduce((sum, item) => sum + item.sent - goodOf(item), 0);

  async function close(action: 'receive' | 'lost') {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/returns/${value.sellerOrderId}/${action}`, {
        body: {
          ...(action === 'receive'
            ? {
                items: value.items.map((item) => ({
                  offerId: item.offerId,
                  restocked: goodOf(item),
                })),
                feeMinor,
              }
            : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      setStep(null);
      await onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  const noteField = (
    <Field
      label={say(locale, ['Note (facultative)', 'ملاحظة (اختيارية)', 'Note (optional)'])}
      value={note}
      onChangeText={setNote}
      maxLength={300}
    />
  );
  return (
    <Card>
      <View style={styles.row}>
        <Text style={[text.heading, styles.grow]}>
          #{value.sellerOrderId.slice(0, 8).toUpperCase()} {value.customer ?? ''}
        </Text>
        <Badge
          label={
            value.stage === 'RECEIVED'
              ? say(locale, ['Récupéré', 'تم الاسترجاع', 'Collected'])
              : value.stage === 'LOST'
                ? say(locale, ['Perdu', 'مفقود', 'Lost'])
                : say(locale, ['À récupérer', 'للاسترجاع', 'To collect'])
          }
          tone={value.stage === 'RECEIVED' ? 'good' : value.stage === 'LOST' ? 'bad' : 'wait'}
        />
      </View>
      <Text style={text.muted}>
        {say(locale, FAILURE_LABELS[value.reason])}
        {value.carrier ? ` · ${value.carrier}` : ''} ·{' '}
        {value.closedAt
          ? formatDate(value.closedAt, locale)
          : say(locale, [`depuis ${days} j`, `منذ ${days} يوم`, `${days} d ago`])}
      </Text>
      {value.items.map((item) => (
        <Text key={item.offerId} style={text.body}>
          {withVariant(localized(item.title, locale), item.variantLabel)} × {item.sent}
        </Text>
      ))}
      {value.late ? (
        <Notice tone="error">
          {say(locale, [
            `Pas encore revenu après ${days} jours : réclamez-le au transporteur.`,
            `لم يعد بعد ${days} يومًا: طالب به شركة التوصيل.`,
            `Still not back after ${days} days: claim it from the carrier.`,
          ])}
        </Notice>
      ) : null}
      {value.depositMinor && value.stage !== 'RECEIVED' ? (
        <Text style={text.muted}>
          {say(locale, [
            `Le client vous a versé un acompte de ${formatMoney(value.depositMinor, locale)} : réglez-le avec lui.`,
            `دفع لك الزبون عربونًا قدره ${formatMoney(value.depositMinor, locale)}: سوِّ ذلك معه.`,
            `The customer paid you a ${formatMoney(value.depositMinor, locale)} deposit: settle it with them.`,
          ])}
        </Text>
      ) : null}
      {value.stage === 'RECEIVED' ? (
        <Text style={text.body}>
          {say(locale, [
            `${value.items.reduce((n, item) => n + (item.restocked ?? 0), 0)} pièce(s) remise(s) en stock`,
            `${value.items.reduce((n, item) => n + (item.restocked ?? 0), 0)} قطعة أُعيدت إلى المخزون`,
            `${value.items.reduce((n, item) => n + (item.restocked ?? 0), 0)} piece(s) back in stock`,
          ])}
          {damagedPieces(value.items) > 0
            ? say(locale, [
                `, ${damagedPieces(value.items)} abîmée(s)`,
                `، ${damagedPieces(value.items)} تالفة`,
                `, ${damagedPieces(value.items)} damaged`,
              ])
            : ''}
        </Text>
      ) : null}
      {value.feeMinor !== null ? (
        <Text style={text.muted}>
          {say(locale, ['Frais de retour', 'مصاريف الإرجاع', 'Return fee'])} :{' '}
          {formatMoney(value.feeMinor, locale)}
        </Text>
      ) : null}
      {value.note ? <Text style={text.muted}>{value.note}</Text> : null}
      {step === 'receive' ? (
        <>
          <Text style={text.heading}>
            {say(locale, [
              'Combien de pièces en bon état ?',
              'كم قطعة بحالة جيدة؟',
              'How many pieces in good condition?',
            ])}
          </Text>
          {value.items.map((item) => (
            <View key={item.offerId} style={styles.row}>
              <Text style={[text.body, styles.grow]} numberOfLines={2}>
                {withVariant(localized(item.title, locale), item.variantLabel)}
              </Text>
              <Stepper
                value={goodOf(item)}
                decreaseLabel={say(locale, ['Moins', 'أقل', 'Less'])}
                increaseLabel={say(locale, ['Plus', 'أكثر', 'More'])}
                min={0}
                max={item.sent}
                onChange={(next) => setGood({ ...good, [item.offerId]: next })}
              />
            </View>
          ))}
          {damaged > 0 ? (
            <Text style={text.muted}>
              {say(locale, [
                `${damaged} pièce(s) abîmée(s) ou manquante(s) : hors stock.`,
                `${damaged} قطعة تالفة أو ناقصة: خارج المخزون.`,
                `${damaged} damaged or missing piece(s): not restocked.`,
              ])}
            </Text>
          ) : null}
          <Field
            label={say(locale, [
              'Frais de retour payés (DA)',
              'مصاريف الإرجاع المدفوعة (دج)',
              'Return fee paid (DA)',
            ])}
            hint={say(locale, [
              'Écrivez 0 si vous n’avez rien payé.',
              'اكتب 0 إن لم تدفع شيئًا.',
              'Write 0 if you paid nothing.',
            ])}
            value={fee}
            onChangeText={setFee}
            keyboardType="decimal-pad"
          />
          {noteField}
          <Button
            label={say(locale, ['Remettre en stock', 'إعادة إلى المخزون', 'Put back in stock'])}
            busy={busy}
            disabled={feeMinor === null}
            why={
              feeMinor === null
                ? say(locale, [
                    'Indiquez les frais de retour.',
                    'أدخل مصاريف الإرجاع.',
                    'Enter the return fee.',
                  ])
                : null
            }
            onPress={() => void close('receive')}
          />
        </>
      ) : null}
      {step === 'lost' ? (
        <>
          <Notice>
            {say(locale, [
              'Rien ne revient en stock. S’il est retrouvé, vous pourrez encore le récupérer ici.',
              'لا يعود شيء إلى المخزون. إن وُجد لاحقًا يمكنك استرجاعه هنا.',
              'Nothing goes back in stock. If it turns up, you can still collect it here.',
            ])}
          </Notice>
          {noteField}
          <Button
            label={say(locale, ['Déclarer perdu', 'التصريح بالفقدان', 'Mark as lost'])}
            variant="danger"
            busy={busy}
            onPress={() => void close('lost')}
          />
        </>
      ) : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {step ? (
        <Button label={t.common.cancel} variant="secondary" onPress={() => setStep(null)} />
      ) : (
        <>
          {value.stage !== 'RECEIVED' ? (
            <Button
              label={
                value.stage === 'LOST'
                  ? say(locale, ['Il est retrouvé', 'تم العثور عليه', 'It turned up'])
                  : say(locale, [
                      'J’ai récupéré le colis',
                      'استرجعت الطرد',
                      'I collected the parcel',
                    ])
              }
              variant={value.stage === 'LOST' ? 'secondary' : 'strong'}
              onPress={() => setStep('receive')}
            />
          ) : null}
          {value.stage === 'RETURNING' ? (
            <Button
              label={say(locale, ['Colis perdu', 'طرد مفقود', 'Parcel lost'])}
              variant="secondary"
              onPress={() => setStep('lost')}
            />
          ) : null}
          {link ? (
            <Button
              label={say(locale, ['Voir la commande', 'عرض الطلب', 'View the order'])}
              variant="secondary"
              onPress={() => router.push(`/seller/order/${value.sellerOrderId}`)}
            />
          ) : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
});
