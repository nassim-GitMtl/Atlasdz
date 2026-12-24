import { OrderSteps, stepLabel } from '@/components/order-steps';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { ShopWhatsapp } from '@/components/shop-whatsapp';
import { shopPhoneLocal } from '@/lib/whatsapp';
import { Text } from '@/components/text';
import { Fennou } from '@/components/fennou';

import { Badge, Button, Card, LoadState, Notice, Screen, text } from '@/components/ui';
import { DiscountRow } from '@/components/discount-row';
import { OrderEdits } from '@/components/order-edits';
import { TrackParcel } from '@/components/track-parcel';
import { NotDelivered } from '@/components/not-delivered';
import { SellerLegal } from '@/components/seller-legal';
import { errorCode } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { fill, formatDate, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { canReviewOrder } from '@/lib/reviews';
import { canCancel, canConfirmReceipt, statusTone } from '@/lib/order-status';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { CustomerOrder, SellerOrder, SupportCase } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { PreorderNote } from '@/components/preorder-note';
import { PreorderSteps } from '@/components/preorder-steps';
import { simpleStep, withPack, withVariant } from '@/lib/collections';
import { courierLine, pickupLine } from '@/lib/courier-status';
import { ownTracking, shopDelivers } from '@/lib/ship';

/** « Confirmez votre commande » on the order (2026-12-12); off since 2026-12-20 (owner). */
const ASK_CLIENT_CONFIRMATION: boolean = false;

type Action = { readonly sellerOrderId: string; readonly kind: 'cancel' | 'confirm-delivery' };

/** The day a reported delivery is confirmed automatically (7 days after the shop's report). */
function autoConfirmOn(
  order: { readonly history: readonly { status: string; occurredAt: string }[] },
  locale: 'fr' | 'ar' | 'en',
) {
  const reported = [...order.history].reverse().find((h) => h.status === 'DELIVERY_REPORTED');
  const at = new Date(reported?.occurredAt ?? Date.now());
  at.setDate(at.getDate() + 7);
  return formatDate(at.toISOString(), locale);
}

export default function OrderScreen() {
  const { orderId, placed } = useLocalSearchParams<{ orderId: string; placed?: string }>();
  const { t, locale } = useI18n();
  const session = useSession();
  const cart = useCart();
  const order = useRequest(`order:${orderId}`, () =>
    session.request<CustomerOrder>(`/api/v1/orders/${encodeURIComponent(orderId)}`),
  );
  const cases = useRequest(`cases:${orderId}`, () =>
    session.request<{ items: SupportCase[] }>('/api/v1/support'),
  );
  // Destructive or binding actions ask once more, inside the screen.
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [reordered, setReordered] = useState(false);

  async function run(action: Action, sellerOrder: SellerOrder) {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/orders/seller-orders/${sellerOrder.id}/${action.kind}`, {
        body: { expectedVersion: sellerOrder.version },
      });
      setPending(null);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
      await order.reload();
    }
  }

  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  async function answer(data: CustomerOrder, value: 'CONFIRMED' | 'DISOWNED') {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/orders/${data.id}/confirmation`, { body: { answer: value } });
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
      await order.reload();
    }
  }

  async function reorder(data: CustomerOrder) {
    setBusy(true);
    setFailure(null);
    let added = 0;
    for (const item of data.sellerOrders.flatMap((sellerOrder) => sellerOrder.snapshot.items)) {
      try {
        // Signed in here: the account's cart, so the product slug is not needed.
        await cart.add(item.offerId, item.quantity, '', false, item.packSize ?? 1);
        added += 1;
      } catch (error) {
        // Offers that are no longer sold are skipped; the rest still goes to the cart.
        if (errorCode(error) === 'NETWORK') {
          setFailure('NETWORK');
          break;
        }
      }
    }
    setBusy(false);
    setReordered(added > 0);
    if (added === 0) setFailure((current) => current ?? 'CART_OFFER_UNAVAILABLE');
  }

  const data = order.data;
  const caseFor = (sellerOrderId: string) =>
    cases.data?.items.find((item) => item.sellerOrderId === sellerOrderId);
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
          {/* One Fennou at most: a cheer right after ordering (the server returned the order),
              else the scooter while a parcel is on its way. */}
          {placed === '1' ? (
            <View style={styles.fennou}>
              <Fennou variant="order-confirmed" size={88} />
            </View>
          ) : data.sellerOrders.some((seller) => seller.status === 'SHIPPED') ? (
            <View style={styles.fennou}>
              <Fennou variant="delivery-tracking" size={80} />
            </View>
          ) : null}
          <Card>
            <Text style={text.heading}>
              {fill(t.orders.placedOn, { date: formatDate(data.quote.createdAt, locale, true) })}
            </Text>
            <View style={styles.row}>
              <Text style={[text.body, styles.grow]}>{t.order.total}</Text>
              <Text style={text.price}>{formatMoney(data.quote.totalMinor, locale)}</Text>
            </View>
            <Text style={text.muted}>
              {data.paymentState === 'CASH_ON_DELIVERY' ? t.order.cod : t.order.test}
            </Text>
            {reordered ? (
              <>
                <Notice tone="success">{t.order.reordered}</Notice>
                <Button
                  label={t.product.viewCart}
                  variant="secondary"
                  onPress={() => router.navigate('/cart')}
                />
              </>
            ) : (
              <Button
                label={t.order.reorder}
                variant="secondary"
                busy={busy && pending === null}
                onPress={() => void reorder(data)}
              />
            )}
          </Card>
          {/* Off since 2026-12-20 (owner): ordering is the confirmation. */}
          {ASK_CLIENT_CONFIRMATION &&
          data.sellerOrders.some(
            (sellerOrder) =>
              sellerOrder.status === 'AWAITING_SELLER' &&
              sellerOrder.customerConfirmation?.confirmedAt === null &&
              !sellerOrder.customerConfirmation.disowned,
          ) ? (
            // « Confirmez votre commande » (owner, 2026-12-12): shops accept only after it.
            <Card>
              <Text style={text.heading}>
                {words('Confirmez votre commande', 'أكّد طلبك', 'Confirm your order')}
              </Text>
              <Text style={text.body}>
                {words(
                  `La boutique prépare votre commande dès que vous la confirmez. À payer à la livraison : ${formatMoney(data.quote.totalMinor, locale)}.`,
                  `يحضّر المتجر طلبك بمجرد تأكيده. المبلغ عند الاستلام: ${formatMoney(data.quote.totalMinor, locale)}.`,
                  `The shop prepares your order as soon as you confirm it. To pay on delivery: ${formatMoney(data.quote.totalMinor, locale)}.`,
                )}
              </Text>
              <Button
                label={words('Oui, je confirme', 'نعم، أؤكد', 'Yes, I confirm')}
                busy={busy}
                onPress={() => void answer(data, 'CONFIRMED')}
              />
              <Button
                label={words('Ce n’est pas moi', 'لست أنا', 'This is not me')}
                variant="secondary"
                disabled={busy}
                onPress={() => void answer(data, 'DISOWNED')}
              />
            </Card>
          ) : null}
          {data.sellerOrders.map((sellerOrder) => {
            const asking = pending?.sellerOrderId === sellerOrder.id ? pending : null;
            const supportCase = caseFor(sellerOrder.id);
            const history = [...sellerOrder.history].sort((a, b) => a.version - b.version);
            return (
              <Card key={sellerOrder.id}>
                <View style={styles.row}>
                  <Text style={[text.heading, styles.grow]}>{sellerOrder.snapshot.sellerName}</Text>
                  <Badge
                    label={stepLabel(simpleStep(sellerOrder.status), false, locale)}
                    tone={statusTone(sellerOrder.status)}
                  />
                </View>
                <OrderSteps
                  status={sellerOrder.status}
                  seller={false}
                  locale={locale}
                  detail={t.status[sellerOrder.status]}
                />
                <OrderEdits order={sellerOrder} />
                {sellerOrder.status === 'DELIVERY_FAILED' ? (
                  <NotDelivered order={sellerOrder} />
                ) : null}
                {sellerOrder.snapshot.sellerLegal ? (
                  <SellerLegal
                    legal={sellerOrder.snapshot.sellerLegal}
                    note={t.order.legalAtOrder}
                    collapsible
                  />
                ) : null}
                {sellerOrder.snapshot.items.map((item) => (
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
                      <PreorderNote preorder={item.preorder} placedAt={sellerOrder.createdAt} />
                    ) : null}
                  </Fragment>
                ))}
                {sellerOrder.snapshot.items.some((item) => item.preorder) &&
                !['REJECTED', 'CANCELLED', 'EXPIRED'].includes(sellerOrder.status) ? (
                  <PreorderSteps order={sellerOrder} />
                ) : null}
                <View style={styles.row}>
                  <Text style={[text.muted, styles.grow]}>{t.order.shipping}</Text>
                  <Text style={text.muted}>
                    {formatMoney(sellerOrder.snapshot.shippingFeeMinor, locale)}
                  </Text>
                </View>
                <DiscountRow discount={sellerOrder.snapshot.discount} />
                {sellerOrder.snapshot.courier ? (
                  <Text style={text.muted}>
                    {sellerOrder.snapshot.courier.name} ·{' '}
                    {sellerOrder.snapshot.courier.desk
                      ? `${t.couriers.office} : ${sellerOrder.snapshot.courier.desk.name}${sellerOrder.snapshot.courier.desk.address ? `, ${sellerOrder.snapshot.courier.desk.address}` : ''}`
                      : t.couriers.home}
                  </Text>
                ) : sellerOrder.snapshot.deliveryRate?.desk ? (
                  // The office the customer picked (livraison simple, 2026-12-22).
                  <Text style={text.body}>
                    {`${t.couriers.office} : ${sellerOrder.snapshot.deliveryRate.desk.name}${sellerOrder.snapshot.deliveryRate.desk.address ? `, ${sellerOrder.snapshot.deliveryRate.desk.address}` : ''}`}
                  </Text>
                ) : sellerOrder.snapshot.deliveryRate?.mode === 'STOP_DESK' ? (
                  <Text style={text.muted}>{t.checkout.stopDeskChosen}</Text>
                ) : null}
                {sellerOrder.shipment ? (
                  <Text style={text.muted}>
                    {shopDelivers(sellerOrder.shipment.carrier)
                      ? words(
                          'Livré par la boutique',
                          'التوصيل من طرف المتجر',
                          'Delivered by the shop',
                        )
                      : fill(t.order.carrier, { carrier: sellerOrder.shipment.carrier })}
                    {ownTracking(sellerOrder.id, sellerOrder.shipment)
                      ? `\n${fill(t.order.tracking, { tracking: sellerOrder.shipment.trackingReference })}`
                      : ''}
                  </Text>
                ) : null}
                {sellerOrder.shipment ? (
                  <TrackParcel orderId={sellerOrder.id} shipment={sellerOrder.shipment} customer />
                ) : null}
                {sellerOrder.pickupOffice ? (
                  // The office the shop chose, with its map (owner, 2026-12-19).
                  <>
                    <Text style={text.body}>
                      {fill(t.order.pickupOffice, { name: sellerOrder.pickupOffice.name })}
                      {sellerOrder.pickupOffice.address
                        ? `\n${sellerOrder.pickupOffice.address}`
                        : ''}
                    </Text>
                    {sellerOrder.pickupOffice.mapsUrl ? (
                      <Button
                        label={t.order.openMap}
                        variant="secondary"
                        onPress={() =>
                          void Linking.openURL(sellerOrder.pickupOffice?.mapsUrl ?? '')
                        }
                      />
                    ) : null}
                  </>
                ) : sellerOrder.courierPickup ? (
                  <Text style={text.body}>{pickupLine(sellerOrder.courierPickup, t)}</Text>
                ) : null}
                {sellerOrder.courierStatus ? (
                  <Text style={text.body}>{courierLine(sellerOrder.courierStatus, t, locale)}</Text>
                ) : null}
                {history.length > 0 ? (
                  <View style={styles.timeline}>
                    <Text style={text.muted}>{t.order.timeline}</Text>
                    {history.map((entry, index) => (
                      <View key={entry.version} style={styles.step}>
                        <View
                          style={[styles.dot, index === history.length - 1 && styles.dotCurrent]}
                        />
                        <View style={styles.grow}>
                          <Text style={text.body}>
                            {entry.reason === 'TRACKING_CHANGED'
                              ? words('Suivi mis à jour', 'تم تحديث التتبع', 'Tracking updated')
                              : t.status[entry.status]}
                          </Text>
                          <Text style={styles.stepMeta}>
                            {formatDate(entry.occurredAt, locale, true)} ·{' '}
                            {t.attribution[entry.attribution]}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
                {asking ? (
                  <>
                    <Notice>
                      {asking.kind === 'cancel'
                        ? fill(t.order.cancelQuestion, { seller: sellerOrder.snapshot.sellerName })
                        : t.order.confirmReceiptQuestion}
                    </Notice>
                    <Button
                      label={t.common.confirm}
                      variant={asking.kind === 'cancel' ? 'danger' : 'primary'}
                      busy={busy}
                      onPress={() => void run(asking, sellerOrder)}
                    />
                    <Button
                      label={t.common.cancel}
                      variant="secondary"
                      onPress={() => setPending(null)}
                    />
                  </>
                ) : (
                  <>
                    {canConfirmReceipt(sellerOrder.status) ? (
                      // Confirmed automatically 7 days after the shop's report (2026-12-11).
                      <Text style={text.muted}>
                        {fill(
                          locale === 'ar'
                            ? 'إن لم تؤكد، سيُؤكَّد الاستلام تلقائيًا في {date}. هل هناك مشكلة؟ افتح طلب مساعدة.'
                            : locale === 'en'
                              ? 'Without your answer, receipt is confirmed automatically on {date}. A problem? Open a help request.'
                              : 'Sans réponse de votre part, la réception sera confirmée automatiquement le {date}. Un problème ? Ouvrez une demande d’aide.',
                          { date: autoConfirmOn(sellerOrder, locale) },
                        )}
                      </Text>
                    ) : null}
                    {canConfirmReceipt(sellerOrder.status) ? (
                      <Button
                        label={t.order.confirmReceipt}
                        onPress={() =>
                          setPending({ sellerOrderId: sellerOrder.id, kind: 'confirm-delivery' })
                        }
                      />
                    ) : null}
                    {canCancel(
                      sellerOrder.status,
                      sellerOrder.preorderImport?.stage,
                      Boolean(sellerOrder.edits?.length) && !sellerOrder.shipment,
                    ) ? (
                      <Button
                        label={t.order.cancel}
                        variant="secondary"
                        onPress={() =>
                          setPending({ sellerOrderId: sellerOrder.id, kind: 'cancel' })
                        }
                      />
                    ) : null}
                    {canReviewOrder(sellerOrder.status) ? (
                      <Button
                        label={t.reviews.rateItems}
                        variant={canConfirmReceipt(sellerOrder.status) ? 'secondary' : 'primary'}
                        onPress={() => router.push(`/rate/${sellerOrder.id}`)}
                      />
                    ) : null}
                    <Button
                      label={
                        locale === 'ar'
                          ? 'راسل المتجر'
                          : locale === 'en'
                            ? 'Message the shop'
                            : 'Écrire à la boutique'
                      }
                      onPress={() => router.push(`/messages/${sellerOrder.id}?order=${data.id}`)}
                    />
                    {sellerOrder.carrier ? (
                      // The courier the shop chose when accepting (owner, 2026-12-12).
                      <Text style={text.muted}>
                        {words('Expédié avec ', 'يُشحن مع ', 'Shipped with ')}
                        {sellerOrder.carrier.choice.kind === 'SHOP'
                          ? words(
                              'la livraison de la boutique',
                              'توصيل المتجر',
                              'the shop’s own delivery',
                            )
                          : sellerOrder.carrier.label}
                      </Text>
                    ) : null}
                    {(sellerOrder.sellerPhones ?? []).map((phone) => (
                      <Button
                        key={phone}
                        label={`${words('Appeler la boutique', 'اتصل بالمتجر', 'Call the shop')} · ${shopPhoneLocal(phone)}`}
                        variant="secondary"
                        onPress={() => void Linking.openURL(`tel:+${phone}`)}
                      />
                    ))}
                    <ShopWhatsapp
                      number={sellerOrder.sellerWhatsapp}
                      message={
                        locale === 'ar'
                          ? `السلام عليكم، بخصوص طلبي في أطلس دي زد رقم ${sellerOrder.id.slice(0, 8)}.`
                          : locale === 'en'
                            ? `Hello, about my Atlas DZ order no. ${sellerOrder.id.slice(0, 8)}.`
                            : `Bonjour, à propos de ma commande Atlas DZ n° ${sellerOrder.id.slice(0, 8)}.`
                      }
                    />
                    <Button
                      label={supportCase ? t.order.viewCase : t.order.help}
                      variant="secondary"
                      onPress={() =>
                        supportCase
                          ? router.push(`/support/${supportCase.id}`)
                          : router.push(`/support/new?sellerOrderId=${sellerOrder.id}`)
                      }
                    />
                  </>
                )}
              </Card>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fennou: { alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  timeline: { gap: 8, paddingTop: 4 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: colors.line },
  dotCurrent: { backgroundColor: colors.olive },
  stepMeta: { fontSize: 13, color: colors.muted },
});
