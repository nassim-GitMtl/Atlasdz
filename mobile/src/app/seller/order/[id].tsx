import { OrderSteps, stepLabel } from '@/components/order-steps';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useRef, useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import {
  Badge,
  Button,
  Card,
  Checkbox,
  Field,
  LoadState,
  Notice,
  Screen,
  Section,
  Segmented,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import {
  canReject,
  canReportFailure,
  nextSellerAction,
  simpleStep,
  type SellerAction,
  withPack,
  withVariant,
} from '@/lib/collections';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { SHOP_URL } from '@/lib/config';
import { stepMessage, whatsappLink, whatsappNumber } from '@/lib/whatsapp';
import { courierLine, pickupLine } from '@/lib/courier-status';
import { statusTone } from '@/lib/order-status';
import { deliverySlip } from '@/lib/seller-tools';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type {
  CarrierChoice,
  CustomerSignal,
  FailureReason,
  ParcelReturn,
  SellerCarriers,
  SellerOrder,
  ShippingOffice,
} from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { contactEditable, customerDesk } from '@/lib/shop-order';
import { askedDeposit, isPreorderOrder, importStep } from '@/lib/preorder';
import { dinarsText, parseDinars } from '@/lib/collections';
import { PreorderNote } from '@/components/preorder-note';
import { OrderNotes } from '@/components/order-notes';
import { DiscountRow } from '@/components/discount-row';
import { YalidineShipCard } from '@/components/simple-delivery-cards';
import {
  draftOf,
  ownTracking,
  shipChoices,
  shipmentOf,
  shopDelivers,
  type ShipDraft,
} from '@/lib/ship';
import { ShipFields } from '@/components/ship-fields';
import { OptionChips } from '@/components/option-chips';
import { ReturnCard } from '@/components/return-card';
import { FAILURE_LABELS, FAILURE_REASONS } from '@/lib/returns';
import { TrackParcel } from '@/components/track-parcel';
import { ImportStep } from '@/components/import-step';

type Reason = 'OUT_OF_STOCK' | 'DELIVERY_UNAVAILABLE' | 'UNABLE_TO_FULFILL' | 'RISKY_CUSTOMER';
type Pending = SellerAction | 'REPORT_DELIVERY_FAILED' | 'REJECT' | 'TRACKING';

/** The company chosen when accepting the order, or by the customer; null when there is none. */
const orderCompany = (data: SellerOrder) =>
  data.carrier && data.carrier.choice.kind !== 'SHOP'
    ? data.carrier.label
    : (data.snapshot.courier?.name ?? null);

/** The day a reported delivery is confirmed automatically (7 days after the report). */
function autoConfirmOn(data: SellerOrder, locale: 'fr' | 'ar' | 'en') {
  const reported = [...data.history].reverse().find((h) => h.status === 'DELIVERY_REPORTED');
  const at = new Date(reported?.occurredAt ?? Date.now());
  at.setDate(at.getDate() + 7);
  return formatDate(at.toISOString(), locale);
}

export default function SellerOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const session = useSession();
  const order = useRequest(`seller-order:${id}`, () =>
    session.request<SellerOrder>(`/api/v1/seller/orders/${encodeURIComponent(id)}`),
  );
  // Read again when coming back from « Modifier la commande ».
  const shown = useRef(false);
  const reloadOrder = order.reload;
  useFocusEffect(
    useCallback(() => {
      if (shown.current) void reloadOrder();
      shown.current = true;
    }, [reloadOrder]),
  );
  const signal = useRequest(`signal:${id}`, () =>
    session.request<CustomerSignal>(
      `/api/v1/seller/orders/${encodeURIComponent(id)}/customer-signal`,
    ),
  );
  const [pending, setPending] = useState<Pending | null>(null);
  // « Expédier » and « Modifier le suivi »: null until the shop changes something.
  const [typedShip, setTypedShip] = useState<ShipDraft | null>(null);
  const [reason, setReason] = useState<Reason>('OUT_OF_STOCK');
  // Why the parcel was not delivered (owner, 2026-12-24).
  const [failureReason, setFailureReason] = useState<FailureReason | null>(null);
  // 2+ failed deliveries in 90 days (account or phone): warning and free cancel (2026-12-20).
  const risky = (signal.data?.recentFailedDeliveries ?? 0) >= 2;
  // Confirming a reported delivery: the shop ticks that it checked it (owner, 2026-12-11).
  const [verified, setVerified] = useState(false);
  // The client confirmed by phone / WhatsApp, ticked by the shop (owner, 2026-12-12).
  // The courier picked at acceptance (owner, 2026-12-12): the shop's default first.
  const carriers = useRequest('seller-carriers', () =>
    session.request<SellerCarriers>('/api/v1/seller/delivery/carriers'),
  );
  const [carrierPick, setCarrierPick] = useState<string | null>(null);
  const [otherName, setOtherName] = useState('');
  const [rememberCarrier, setRememberCarrier] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // A pre-order is accepted with the deposit the shop received (owner, 2026-12-20).
  const [deposit, setDeposit] = useState<string | null>(null);
  const depositText = (data: SellerOrder) => {
    const asked = askedDeposit(data);
    return deposit ?? (asked === null ? '' : dinarsText(asked));
  };
  const depositMinor = (data: SellerOrder) => {
    const minor = parseDinars(depositText(data));
    return minor !== null && minor >= 100 ? minor : null;
  };

  async function confirm(data: SellerOrder, action: Pending) {
    setBusy(true);
    setFailure(null);
    try {
      if (action === 'REJECT') {
        await session.request(`/api/v1/seller/orders/${data.id}/reject`, {
          body: { expectedVersion: data.version, reasonCode: reason },
        });
      } else if (action === 'TRACKING') {
        if (typeof shipment !== 'object') return;
        await session.request(`/api/v1/seller/orders/${data.id}/tracking`, {
          body: {
            expectedVersion: data.version,
            shipment: { method: data.shipment?.method, ...shipment },
          },
        });
      } else {
        let version = data.version;
        // Simple steps: « Expédier » from Acceptée records the preparation first.
        if (action === 'SHIP' && data.status === 'ACCEPTED') {
          const prepared = await session.request<SellerOrder>(
            `/api/v1/seller/orders/${data.id}/transition`,
            { body: { action: 'PREPARE', expectedVersion: version } },
          );
          version = prepared.version;
        }
        await session.request(`/api/v1/seller/orders/${data.id}/transition`, {
          body: {
            action,
            expectedVersion: version,
            ...(action === 'SHIP' && typeof shipment === 'object'
              ? {
                  shipment: {
                    // Live orders use the real method; local test orders the test one.
                    method: data.dataClass === 'live' ? 'SELLER_ARRANGED' : 'SELLER_ARRANGED_TEST',
                    ...shipment,
                  },
                }
              : {}),
            ...(action === 'CONFIRM_DELIVERY' ? { verified: true } : {}),
            ...(action === 'REPORT_DELIVERY_FAILED' && failureReason ? { failureReason } : {}),
            ...(action === 'ACCEPT' && isPreorderOrder(data)
              ? { depositMinor: depositMinor(data) ?? 0 }
              : {}),
            ...(action === 'ACCEPT' && carriers.data
              ? {
                  carrier: chosenCarrier(),
                  ...(rememberCarrier ? { rememberDefault: true } : {}),
                }
              : {}),
          },
        });
      }
      setPending(null);
      setTypedShip(null);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
      await order.reload();
    }
  }

  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const carrierKey = (choice: CarrierChoice) =>
    choice.kind === 'OWN'
      ? `OWN:${choice.provider}`
      : choice.kind === 'ATLAS'
        ? `ATLAS:${choice.accountId}`
        : choice.kind;
  const currentCarrier = () =>
    carrierPick ?? (carriers.data?.default ? carrierKey(carriers.data.default) : 'SHOP');
  function chosenCarrier(): CarrierChoice {
    const [kind, ref = ''] = currentCarrier().split(':');
    if (kind === 'OWN' && (ref === 'yalidine' || ref === 'ecotrack'))
      return { kind: 'OWN', provider: ref };
    if (kind === 'ATLAS') return { kind: 'ATLAS', accountId: ref };
    if (kind === 'OTHER') {
      const fallback = carriers.data?.default?.kind === 'OTHER' ? carriers.data.default.name : '';
      return { kind: 'OTHER', name: otherName.trim() || fallback };
    }
    return { kind: 'SHOP' };
  }

  async function recordClientConfirmation(data: SellerOrder, channel: 'PHONE' | 'WHATSAPP') {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/orders/${data.id}/customer-confirmed`, {
        body: { channel },
      });
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
      await order.reload();
    }
  }

  const data = order.data;
  // The office a pickup order goes to (owner, 2026-12-19): picked from the shop's offices.
  const pickupOpen =
    data?.snapshot.deliveryRate?.mode === 'STOP_DESK' &&
    ['ACCEPTED', 'PREPARING', 'SHIPPED', 'DELIVERY_FAILED'].includes(data.status);
  // The office the customer picked at checkout replaces the shop's manual offices (2026-12-22).
  const pickedDesk = data ? customerDesk(data.snapshot) : null;
  const offices = useRequest(pickupOpen && !pickedDesk ? 'seller-offices' : null, () =>
    session.request<{ items: ShippingOffice[] }>('/api/v1/seller/shipping-offices'),
  );
  async function chooseOffice(officeId: string) {
    if (!data) return;
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/orders/${data.id}/office`, { body: { officeId } });
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
      await order.reload();
    }
  }
  // The parcel coming back after « Échec de livraison » (owner, 2026-12-24).
  const back = useRequest(data?.status === 'DELIVERY_FAILED' ? `seller-return:${id}` : null, () =>
    session.request<ParcelReturn>(`/api/v1/seller/returns/${encodeURIComponent(id)}`),
  );
  const officeWords = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  // A pre-order still abroad has an import step first, not « Expédier ».
  const abroad = data ? importStep(data) !== null : false;
  const next = data && !abroad ? nextSellerAction(data.status) : null;
  const contact = data?.deliveryContact;
  const destination = data?.snapshot.deliveryRate?.destination;
  const ship = shipChoices(data ? orderCompany(data) : null);
  const shipDraft: ShipDraft =
    typedShip ??
    (pending === 'TRACKING' && data?.shipment
      ? draftOf(data.id, data.shipment)
      : { pick: ship.pick, other: '', tracking: '' });
  const shipment = shipmentOf({
    ...shipDraft,
    orderId: data?.id ?? '',
    shopLabel: words('Livraison par la boutique', 'توصيل المتجر', 'Shop delivery'),
  });
  const shipMissing =
    shipment === 'PICK'
      ? words('Choisissez qui livre.', 'اختر من يوصل.', 'Choose who delivers.')
      : shipment === 'NAME'
        ? words('Écrivez le nom du livreur.', 'اكتب اسم الموصل.', 'Write the carrier’s name.')
        : shipment === 'TRACKING'
          ? words(
              'Ajoutez le numéro de suivi (lettres, chiffres et tirets).',
              'أضف رقم التتبع (حروف لاتينية وأرقام وشرطات).',
              'Add the tracking number (letters, digits and dashes).',
            )
          : null;

  return (
    <Screen refreshing={order.loading && !!data} onRefresh={() => void order.reload()}>
      <LoadState
        loading={order.loading && !data}
        error={data ? undefined : order.error}
        onRetry={() => void order.reload()}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {data ? (
        <>
          <Card>
            <Text style={styles.ref}>#{data.id.slice(0, 8).toUpperCase()}</Text>
            <View style={styles.row}>
              <Text style={[text.heading, styles.grow]}>
                {formatDate(data.createdAt, locale, true)}
              </Text>
              <Badge
                label={stepLabel(simpleStep(data.status), true, locale)}
                tone={statusTone(data.status)}
              />
            </View>
            <OrderSteps
              status={data.status}
              seller
              locale={locale}
              detail={t.status[data.status]}
            />
            {data.status === 'AWAITING_SELLER' ? (
              <Text style={text.muted}>
                {fill(t.seller.deadline, {
                  date: formatDate(data.acceptanceDeadline, locale, true),
                })}
              </Text>
            ) : null}
          </Card>
          {pending || abroad || next || canReportFailure(data.status) || canReject(data.status) ? (
            <Section title={words('À faire', 'المطلوب الآن', 'To do')}>
              <ImportStep order={data} onDone={() => order.reload()} />
              {abroad ? null : (
                <YalidineShipCard
                  order={data}
                  onCreated={(reference) => {
                    setTypedShip({ pick: 'Yalidine', other: '', tracking: reference });
                  }}
                />
              )}
              {pending ? (
                <Card>
                  {pending === 'SHIP' || pending === 'TRACKING' ? (
                    <ShipFields
                      companies={ship.companies}
                      draft={shipDraft}
                      onChange={setTypedShip}
                    />
                  ) : null}
                  {pending === 'REPORT_DELIVERY_FAILED' ? (
                    <>
                      <Text style={text.heading}>
                        {words(
                          'Pourquoi le colis n’est pas livré ?',
                          'لماذا لم يُسلَّم الطرد؟',
                          'Why was it not delivered?',
                        )}
                      </Text>
                      <OptionChips
                        variants={FAILURE_REASONS.map((id) => ({
                          id,
                          label: say(locale, FAILURE_LABELS[id]),
                        }))}
                        selected={failureReason}
                        onSelect={(id) => setFailureReason(id as FailureReason)}
                      />
                      <Text style={text.muted}>
                        {words(
                          'Le colis passe dans « Retours » : vous le remettrez en stock en le récupérant.',
                          'ينتقل الطرد إلى «المرتجعات»: تعيده إلى المخزون عند استرجاعه.',
                          'The parcel goes to “Returns”: you put it back in stock when you collect it.',
                        )}
                      </Text>
                    </>
                  ) : null}
                  {pending === 'CONFIRM_DELIVERY' ? (
                    <>
                      <Text style={text.muted}>
                        {fill(
                          locale === 'ar'
                            ? 'يؤكد الزبون الاستلام، وإلا يُؤكَّد تلقائيًا في {date}.'
                            : locale === 'en'
                              ? 'The customer confirms receipt; otherwise it is confirmed automatically on {date}.'
                              : 'Le client confirme la réception ; sinon elle est confirmée automatiquement le {date}.',
                          { date: autoConfirmOn(data, locale) },
                        )}
                      </Text>
                      <Checkbox
                        checked={verified}
                        label={
                          locale === 'ar'
                            ? 'تحققت: سُلّم الطرد ودُفع ثمنه (حالة الناقل «سُلّم» أو استلام المال).'
                            : locale === 'en'
                              ? 'I have checked: parcel handed over and paid (courier status “delivered” or cash received).'
                              : 'J’ai vérifié : colis remis et payé (statut transporteur « livré » ou argent reçu).'
                        }
                        onToggle={() => setVerified((now) => !now)}
                      />
                    </>
                  ) : null}
                  {pending === 'REJECT' ? (
                    <>
                      <Text style={text.heading}>{t.seller.rejectReason}</Text>
                      {risky ? (
                        // Free cancel (owner, 2026-12-20): not counted against the shop.
                        <Checkbox
                          checked={reason === 'RISKY_CUSTOMER'}
                          label={say(locale, [
                            'Client à risque (colis refusés) — non compté contre vous',
                            'زبون غير موثوق (طرود مرفوضة) — لا يُحتسب ضدك',
                            'Risky customer (refused parcels) — not counted against you',
                          ])}
                          onToggle={() =>
                            setReason((now) =>
                              now === 'RISKY_CUSTOMER' ? 'OUT_OF_STOCK' : 'RISKY_CUSTOMER',
                            )
                          }
                        />
                      ) : null}
                      {reason === 'RISKY_CUSTOMER' ? null : (
                        <Segmented<Reason>
                          options={[
                            ['OUT_OF_STOCK', t.seller.OUT_OF_STOCK],
                            ['DELIVERY_UNAVAILABLE', t.seller.DELIVERY_UNAVAILABLE],
                            ['UNABLE_TO_FULFILL', t.seller.UNABLE_TO_FULFILL],
                          ]}
                          value={reason}
                          onChange={setReason}
                        />
                      )}
                    </>
                  ) : null}
                  {pending === 'ACCEPT' && carriers.data ? (
                    <>
                      <Text style={text.heading}>
                        {words(
                          'Transporteur pour cette commande',
                          'شركة التوصيل لهذا الطلب',
                          'Courier for this order',
                        )}
                      </Text>
                      {[
                        ...carriers.data.options.map((option) => ({
                          value: carrierKey(option.choice),
                          label:
                            option.choice.kind === 'SHOP'
                              ? words('Livraison par la boutique', 'توصيل المتجر', 'Shop delivery')
                              : option.label,
                        })),
                        {
                          value: 'OTHER',
                          label: words('Autre transporteur', 'شركة أخرى', 'Another courier'),
                        },
                      ].map((option) => (
                        <Checkbox
                          key={option.value}
                          checked={currentCarrier() === option.value}
                          label={option.label}
                          onToggle={() => setCarrierPick(option.value)}
                        />
                      ))}
                      {currentCarrier() === 'OTHER' ? (
                        <Field
                          label={words('Nom du transporteur', 'اسم شركة التوصيل', 'Courier name')}
                          value={otherName}
                          onChangeText={setOtherName}
                          placeholder="ZR Express, Maystro…"
                          maxLength={60}
                        />
                      ) : null}
                      <Checkbox
                        checked={rememberCarrier}
                        label={words(
                          'Garder comme transporteur par défaut',
                          'الاحتفاظ بها كشركة افتراضية',
                          'Keep as default courier',
                        )}
                        onToggle={() => setRememberCarrier((now) => !now)}
                      />
                    </>
                  ) : null}
                  {pending === 'ACCEPT' && isPreorderOrder(data) ? (
                    <Field
                      label={t.seller.depositReceived}
                      value={depositText(data)}
                      onChangeText={setDeposit}
                      keyboardType="decimal-pad"
                      error={depositMinor(data) === null}
                      hint={
                        askedDeposit(data) === null
                          ? t.seller.depositHintFree
                          : fill(t.seller.depositHint, {
                              amount: formatMoney(askedDeposit(data) ?? 0, locale),
                            })
                      }
                    />
                  ) : null}
                  <Notice>
                    {pending === 'TRACKING'
                      ? words(
                          'Le client recevra le nouveau suivi.',
                          'سيصل التتبع الجديد إلى الزبون.',
                          'The customer will get the new tracking.',
                        )
                      : pending === 'REJECT'
                        ? t.seller.reject
                        : t.seller[pending]}
                  </Notice>
                  <Button
                    label={t.common.confirm}
                    variant={
                      pending === 'REJECT' || pending === 'REPORT_DELIVERY_FAILED'
                        ? 'danger'
                        : 'primary'
                    }
                    busy={busy}
                    disabled={
                      (pending === 'ACCEPT' &&
                        isPreorderOrder(data) &&
                        depositMinor(data) === null) ||
                      (pending === 'ACCEPT' &&
                        currentCarrier() === 'OTHER' &&
                        chosenCarrier().kind === 'OTHER' &&
                        (chosenCarrier() as { name: string }).name.length < 2) ||
                      ((pending === 'SHIP' || pending === 'TRACKING') && shipMissing !== null) ||
                      (pending === 'CONFIRM_DELIVERY' && !verified) ||
                      (pending === 'REPORT_DELIVERY_FAILED' && failureReason === null)
                    }
                    why={pending === 'SHIP' || pending === 'TRACKING' ? shipMissing : null}
                    onPress={() => void confirm(data, pending)}
                  />
                  <Button
                    label={t.common.cancel}
                    variant="secondary"
                    onPress={() => {
                      setPending(null);
                      setTypedShip(null);
                    }}
                  />
                </Card>
              ) : (
                <>
                  {next === 'ACCEPT' &&
                  data.customerConfirmation &&
                  (!data.customerConfirmation.shopConfirmedAt ||
                    data.customerConfirmation.disowned) ? (
                    // The shop calls or writes, then records it; only then « Accepter » (2026-12-18).
                    <Card>
                      {data.customerConfirmation.disowned ? (
                        <Notice tone="error">
                          {words(
                            'Le client a répondu « Ce n’est pas moi » : cette commande ne peut pas être acceptée. Refusez-la.',
                            'أجاب الزبون «لست أنا»: لا يمكن قبول هذا الطلب. ارفضه.',
                            'The client answered “This is not me”: this order cannot be accepted. Refuse it.',
                          )}
                        </Notice>
                      ) : (
                        <>
                          <Notice>
                            {words(
                              'Confirmez la commande avec le client (appel ou WhatsApp ci-dessous) avant de l’accepter.',
                              'أكّد الطلب مع الزبون (اتصال أو واتساب أدناه) قبل قبوله.',
                              'Confirm the order with the client (call or WhatsApp below) before accepting it.',
                            )}
                            {data.customerConfirmation.confirmedAt
                              ? ' ' +
                                words(
                                  'Le client a cliqué « Oui » sur le site : appelez-le pour vérifier.',
                                  'نقر الزبون «نعم» على الموقع: اتصل به للتحقق.',
                                  'The client clicked “Yes” on the site: call them to check.',
                                )
                              : ''}
                          </Notice>
                          <Button
                            label={words(
                              'Confirmée par téléphone',
                              'مؤكَّد هاتفيًا',
                              'Confirmed by phone',
                            )}
                            busy={busy}
                            onPress={() => void recordClientConfirmation(data, 'PHONE')}
                          />
                          <Button
                            label={words(
                              'Confirmée par WhatsApp',
                              'مؤكَّد عبر واتساب',
                              'Confirmed on WhatsApp',
                            )}
                            busy={busy}
                            onPress={() => void recordClientConfirmation(data, 'WHATSAPP')}
                          />
                          <Button
                            label={words(
                              '🔒 Accepter — après confirmation',
                              '🔒 قبول — بعد التأكيد',
                              '🔒 Accept — after confirmation',
                            )}
                            variant="secondary"
                            disabled
                            onPress={() => undefined}
                          />
                          <Text style={styles.muted}>
                            {words(
                              `Annulée automatiquement le ${formatDate(data.acceptanceDeadline, locale)} sans confirmation.`,
                              `يُلغى تلقائيًا في ${formatDate(data.acceptanceDeadline, locale)} دون تأكيد.`,
                              `Cancelled automatically on ${formatDate(data.acceptanceDeadline, locale)} without confirmation.`,
                            )}
                          </Text>
                        </>
                      )}
                    </Card>
                  ) : next ? (
                    <Button
                      variant="strong"
                      label={t.seller[next]}
                      onPress={() => setPending(next)}
                    />
                  ) : null}
                  {data.status === 'SHIPPED' && data.shipment ? (
                    <Button
                      label={words('Modifier le suivi', 'تعديل التتبع', 'Change the tracking')}
                      variant="secondary"
                      onPress={() => setPending('TRACKING')}
                    />
                  ) : null}
                  {canReportFailure(data.status) ? (
                    <Button
                      label={t.seller.REPORT_DELIVERY_FAILED}
                      variant="secondary"
                      onPress={() => setPending('REPORT_DELIVERY_FAILED')}
                    />
                  ) : null}
                  {canReject(data.status) ? (
                    <Button
                      label={t.seller.reject}
                      variant="secondary"
                      onPress={() => setPending('REJECT')}
                    />
                  ) : null}
                </>
              )}
            </Section>
          ) : null}
          {data.shipment ? (
            <Section title={words('Suivi', 'التتبع', 'Tracking')}>
              {data.shipment ? (
                <Card>
                  <Text style={text.body}>
                    {shopDelivers(data.shipment.carrier)
                      ? words(
                          'Vous livrez vous-même.',
                          'أنت من يوصل الطلب.',
                          'You deliver it yourself.',
                        )
                      : fill(t.order.carrier, { carrier: data.shipment.carrier })}
                  </Text>
                  {ownTracking(data.id, data.shipment) ? (
                    <Text style={text.body}>
                      {fill(t.order.tracking, { tracking: data.shipment.trackingReference })}
                    </Text>
                  ) : null}
                  <TrackParcel orderId={data.id} shipment={data.shipment} />
                  {data.courierPickup ? (
                    <Text style={text.body}>{pickupLine(data.courierPickup, t)}</Text>
                  ) : null}
                  {data.courierStatus ? (
                    <Text style={text.body}>{courierLine(data.courierStatus, t, locale)}</Text>
                  ) : null}
                </Card>
              ) : null}
            </Section>
          ) : null}
          {back.data ? (
            <Section title={words('Retour du colis', 'إرجاع الطرد', 'Parcel return')}>
              <ReturnCard value={back.data} onDone={back.reload} />
            </Section>
          ) : null}
          <Section title={words('Articles et paiement', 'المنتجات والدفع', 'Items and payment')}>
            <Card>
              {data.snapshot.items.map((item) => (
                <Fragment key={item.offerId}>
                  <View style={styles.row}>
                    <Text style={[text.body, styles.grow]}>
                      {withPack(
                        withVariant(localized(item.title, locale), item.variantLabel),
                        item.packSize,
                        locale,
                      )}{' '}
                      × {item.quantity}
                    </Text>
                    <Text style={text.body}>
                      {formatMoney(item.unitPriceMinor * item.quantity, locale)}
                    </Text>
                  </View>
                  {item.preorder ? (
                    <PreorderNote preorder={item.preorder} placedAt={data.createdAt} />
                  ) : null}
                </Fragment>
              ))}
              <View style={styles.row}>
                <Text style={[text.muted, styles.grow]}>{t.order.shipping}</Text>
                <Text style={text.muted}>
                  {formatMoney(data.snapshot.shippingFeeMinor, locale)}
                </Text>
              </View>
              <DiscountRow discount={data.snapshot.discount} />
              <View style={styles.row}>
                <Text style={[text.heading, styles.grow]}>{t.order.total}</Text>
                <Text style={text.price}>{formatMoney(data.snapshot.totalMinor, locale)}</Text>
              </View>
              <Text style={text.muted}>
                {data.paymentState === 'CASH_ON_DELIVERY' ? t.order.cod : t.order.test}
              </Text>
              {contact ? (
                <Button
                  label={t.slip.share}
                  variant="secondary"
                  onPress={() => void Share.share({ message: deliverySlip(data, t.slip, locale) })}
                />
              ) : null}
            </Card>
          </Section>
          <Section title={words('Client et livraison', 'الزبون والتوصيل', 'Customer and delivery')}>
            {contact ? (
              <Card>
                <Text style={text.muted}>{t.seller.customer}</Text>
                <Text style={text.heading}>{contact.recipientName}</Text>
                <Text style={text.body}>
                  {/* Only the parts the client gave (no « , — » when the street is empty). */}
                  {[
                    contact.addressLine?.trim(),
                    contact.city?.trim(),
                    destination ? localized(destination.name, locale) : '',
                    destination?.wilaya ? localized(destination.wilaya.name, locale) : '',
                  ]
                    .filter((part, index, all) => part && all.indexOf(part) === index)
                    .join(', ')}
                </Text>
                {contact.note ? (
                  <Text style={text.muted}>
                    {t.checkout.noteShown} : {contact.note}
                  </Text>
                ) : null}
                <Button
                  label={`${t.seller.call} · ${contact.phone}`}
                  variant="secondary"
                  onPress={() => void Linking.openURL(`tel:${contact.phone}`)}
                />
                {data
                  ? (['fr', 'ar'] as const).map((language) => {
                      // The seller's own WhatsApp, with the step's message they edit and send.
                      // Greyed out when the number is not a mobile WhatsApp accepts (2026-12-20).
                      if (stepMessage(data, language, SHOP_URL) === null) return null;
                      const link = whatsappLink(data, language, SHOP_URL);
                      const confirm = data.status === 'AWAITING_SELLER';
                      return (
                        <Button
                          key={language}
                          label={
                            language === 'fr'
                              ? confirm
                                ? t.seller.whatsappFr
                                : t.seller.tellFr
                              : confirm
                                ? t.seller.whatsappAr
                                : t.seller.tellAr
                          }
                          variant="secondary"
                          disabled={!link}
                          onPress={() => {
                            if (link) void Linking.openURL(link);
                          }}
                        />
                      );
                    })
                  : null}
                {data &&
                stepMessage(data, 'fr', SHOP_URL) !== null &&
                whatsappNumber(contact.phone) === null ? (
                  <Text style={styles.badPhone}>{t.seller.whatsappBadPhone}</Text>
                ) : null}
              </Card>
            ) : null}
            {data && pickedDesk ? (
              <Card>
                <Text style={text.muted}>
                  {officeWords(
                    'Bureau choisi par le client',
                    'المكتب الذي اختاره الزبون',
                    'Office the customer picked',
                  )}
                </Text>
                <Text style={text.heading}>{pickedDesk.name}</Text>
                {pickedDesk.address ? <Text style={text.body}>{pickedDesk.address}</Text> : null}
              </Card>
            ) : data && (pickupOpen || data.pickupOffice) ? (
              <Card>
                <Text style={text.muted}>
                  {officeWords('Bureau de retrait', 'مكتب الاستلام', 'Pickup office')}
                </Text>
                {data.pickupOffice ? (
                  <>
                    <Text style={text.heading}>{data.pickupOffice.name}</Text>
                    {data.pickupOffice.address ? (
                      <Text style={text.body}>{data.pickupOffice.address}</Text>
                    ) : null}
                  </>
                ) : (
                  <Text style={text.body}>
                    {officeWords(
                      'Choisissez le bureau où le client retirera son colis : il le verra avec le lien Google Maps, et il sera dans le message WhatsApp d’expédition.',
                      'اختر المكتب الذي سيستلم منه الزبون طرده: سيراه مع رابط خرائط Google، وسيكون في رسالة واتساب الإرسال.',
                      'Pick the office where the customer collects the parcel: they see it with its Google Maps link, and it is in the WhatsApp shipping message.',
                    )}
                  </Text>
                )}
                {pickupOpen
                  ? (offices.data?.items ?? [])
                      .filter((office) => office.name !== data.pickupOffice?.name)
                      .map((office) => (
                        <Button
                          key={office.id}
                          label={office.name}
                          variant="secondary"
                          busy={busy}
                          onPress={() => void chooseOffice(office.id)}
                        />
                      ))
                  : null}
                {pickupOpen && offices.data && offices.data.items.length === 0 ? (
                  <Button
                    label={officeWords(
                      'Ajouter mes bureaux d’expédition',
                      'إضافة مكاتب الشحن',
                      'Add my shipping offices',
                    )}
                    variant="secondary"
                    onPress={() => router.push('/seller/offices')}
                  />
                ) : null}
              </Card>
            ) : null}
            {signal.data ? (
              <Card>
                <Text style={text.heading}>{t.seller.signal}</Text>
                <Badge
                  label={signal.data.phoneVerified ? t.seller.signalPhone : t.seller.signalPhoneNo}
                  tone={signal.data.phoneVerified ? 'good' : 'wait'}
                />
                {signal.data.emailVerified === false ? (
                  <Badge label={t.seller.signalEmailNo} tone="wait" />
                ) : null}
                {signal.data.buyerConfirmation ? (
                  <Badge
                    label={
                      signal.data.buyerConfirmation.answer === 'CONFIRMED'
                        ? t.seller.buyerConfirmed
                        : signal.data.buyerConfirmation.answer === 'DISOWNED'
                          ? t.seller.buyerDisowned
                          : t.seller.buyerWaiting
                    }
                    tone={
                      signal.data.buyerConfirmation.answer === 'CONFIRMED'
                        ? 'good'
                        : signal.data.buyerConfirmation.answer === 'DISOWNED'
                          ? 'bad'
                          : 'wait'
                    }
                  />
                ) : null}
                {signal.data.deliveredOrders +
                  signal.data.failedDeliveries +
                  signal.data.cancelledOrders ===
                0 ? (
                  <Text style={text.body}>
                    {say(locale, [
                      'Nouveau client sur Atlas DZ',
                      'زبون جديد في أطلس دي زد',
                      'New customer on Atlas DZ',
                    ])}
                  </Text>
                ) : null}
                {risky ? (
                  <Notice tone="error">
                    {say(locale, [
                      `⚠ ${signal.data.recentFailedDeliveries} colis refusés ou non livrés ces 90 derniers jours. Confirmez bien par téléphone avant d’accepter, ou refusez « Client à risque » (non compté contre vous).`,
                      `⚠ ${signal.data.recentFailedDeliveries} طرود مرفوضة أو غير مُسلَّمة خلال 90 يومًا. تأكّد بالهاتف قبل القبول، أو ارفض « زبون غير موثوق » (لا يُحتسب ضدك).`,
                      `⚠ ${signal.data.recentFailedDeliveries} parcels refused or not delivered in 90 days. Confirm by phone before accepting, or refuse « Risky customer » (not counted against you).`,
                    ])}
                  </Notice>
                ) : null}
                <Text style={text.muted}>
                  {say(locale, [
                    'Historique Atlas DZ (compte ou téléphone) :',
                    'السجل في أطلس دي زد (الحساب أو الهاتف):',
                    'Atlas DZ history (account or phone):',
                  ])}
                </Text>
                <Text style={text.body}>
                  {fill(t.seller.signalDelivered, { n: signal.data.deliveredOrders })}
                </Text>
                <Text style={[text.body, signal.data.failedDeliveries > 0 && styles.warn]}>
                  {fill(t.seller.signalFailed, { n: signal.data.failedDeliveries })}
                </Text>
                <Text style={text.body}>
                  {fill(t.seller.signalCancelled, { n: signal.data.cancelledOrders })}
                </Text>
                <Text style={text.muted}>
                  {fill(t.seller.signalAge, { n: signal.data.accountAgeDays })}
                </Text>
              </Card>
            ) : null}
          </Section>
          <Section title={words('Messages et notes', 'الرسائل والملاحظات', 'Messages and notes')}>
            <Button
              label={
                locale === 'ar'
                  ? 'راسل الزبون'
                  : locale === 'en'
                    ? 'Message the customer'
                    : 'Écrire au client'
              }
              variant="secondary"
              onPress={() => router.push(`/messages/${data.id}`)}
            />
            {/* Call notes right after « Appeler le client », before confirming (owner, 2026-12-20). */}
            <OrderNotes sellerOrderId={data.id} />
          </Section>
          {contactEditable(data) ? (
            <Section title={words('Plus d’actions', 'إجراءات أخرى', 'More actions')}>
              {contactEditable(data) ? (
                <Button
                  label={
                    locale === 'ar'
                      ? 'تعديل الطلب'
                      : locale === 'en'
                        ? 'Edit the order'
                        : 'Modifier la commande'
                  }
                  variant="secondary"
                  onPress={() => router.push(`/seller/order-edit/${data.id}`)}
                />
              ) : null}
            </Section>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  warn: { color: colors.danger, fontWeight: '700' },
  badPhone: { color: colors.warning, fontWeight: '700' },
  muted: { color: colors.muted },
  ref: { fontSize: 13, fontWeight: '700', color: colors.muted },
});
