import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { Fennou } from '@/components/fennou';
import { Photo } from '@/components/photo';

import { Button, Card, Checkbox, LoadState, Notice, Screen, text } from '@/components/ui';
import { DiscountRow } from '@/components/discount-row';
import { errorCode } from '@/lib/api';
import { imageUri, webPage } from '@/lib/config';
import { fill, formatMoney, formatTime, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { CheckoutQuote, CustomerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { PreorderNote } from '@/components/preorder-note';
import { PreorderPayment } from '@/components/preorder-payment';
import { requestedPreorderDepositMinor } from '@/lib/preorder';
import { withPack, withVariant } from '@/lib/collections';
import { useLibrary } from '@/lib/library';
import { creditSponsoredClicks } from '@/lib/sponsored';

export default function ReviewScreen() {
  const { quoteId } = useLocalSearchParams<{ quoteId: string }>();
  const { t, locale } = useI18n();
  const session = useSession();
  const library = useLibrary();
  const quote = useRequest(`quote:${quoteId}`, () =>
    session.request<CheckoutQuote>(`/api/v1/checkout/quotes/${encodeURIComponent(quoteId)}`),
  );
  const [accepted, setAccepted] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  const data = quote.data;
  const live = data?.dataClass === 'live';

  async function place() {
    if (!data) return;
    setPlacing(true);
    setFailure(null);
    try {
      // The quote id is the retry key: a repeated tap returns the same order.
      const order = await session.request<CustomerOrder>(
        `/api/v1/checkout/quotes/${data.id}/place`,
        { body: {}, headers: { 'idempotency-key': data.id } },
      );
      // The order saved its address on the account: list it at once.
      library.refreshAddresses();
      // Sponsored products opened in the last 7 days credit the shops' ads (best effort).
      void creditSponsoredClicks(session.request, order.id);
      router.dismissAll();
      router.push(`/order/${order.id}?placed=1`);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setPlacing(false);
    }
  }

  async function resend() {
    if (!session.account) return;
    try {
      await session.request('/api/v1/auth/email/resend', {
        body: { email: session.account.email },
      });
      setResent(true);
    } catch (error) {
      setFailure(errorCode(error));
    }
  }

  const destination = data?.destination;
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const expired = failure === 'QUOTE_EXPIRED' || failure === 'QUOTE_CHANGED';
  const shippingMinor = (data?.sellers ?? []).reduce((n, one) => n + one.shippingFeeMinor, 0);
  const itemsMinor = (data?.totalMinor ?? 0) - shippingMinor;
  const pieces = (data?.sellers ?? []).reduce(
    (n, one) => n + one.items.reduce((m, item) => m + item.quantity, 0),
    0,
  );
  const office = data?.sellers[0]?.deliveryRate?.mode === 'STOP_DESK';
  /** Back to the address with the same products still chosen. */
  const change = () =>
    router.replace({
      pathname: '/checkout',
      params: {
        only: (data?.sellers ?? [])
          .flatMap((one) => one.items.map((item) => item.offerId))
          .join(','),
      },
    });
  return (
    <Screen
      footer={
        data && !expired ? (
          <View style={styles.bar}>
            <View style={styles.barText}>
              <Text style={styles.barLabel} numberOfLines={1}>
                {!live
                  ? t.review.total
                  : accepted
                    ? words('À payer à la réception', 'تدفع عند الاستلام', 'To pay on delivery')
                    : words('Acceptez les conditions', 'اقبل الشروط', 'Accept the terms')}
              </Text>
              <Text style={styles.barTotal} numberOfLines={1} adjustsFontSizeToFit>
                {formatMoney(data.totalMinor, locale)}
              </Text>
            </View>
            <View style={styles.barButton}>
              <Button
                variant="strong"
                label={words('Confirmer', 'تأكيد', 'Confirm')}
                busy={placing}
                disabled={live && !accepted}
                onPress={() => void place()}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      <LoadState
        loading={quote.loading && !data}
        error={data ? undefined : quote.error}
        onRetry={() => void quote.reload()}
      />
      {data ? (
        <>
          {destination || data.deliveryContact ? (
            <Card>
              <View style={styles.row}>
                <View style={styles.icon}>
                  <Ionicons
                    name={office ? 'business-outline' : 'home-outline'}
                    size={20}
                    color={colors.primary}
                  />
                </View>
                <View style={styles.grow}>
                  <Text style={text.heading}>{data.deliveryContact?.recipientName}</Text>
                  <Text style={text.body}>
                    {[
                      data.deliveryContact?.addressLine,
                      destination ? localized(destination.name, locale) : undefined,
                      destination?.wilaya ? localized(destination.wilaya.name, locale) : undefined,
                    ]
                      .filter((part, index, all) => part && all.indexOf(part) === index)
                      .join(', ')}
                  </Text>
                  <Text style={text.muted}>
                    {office
                      ? t.checkout.stopDeskChosen
                      : words('Livraison à domicile', 'التوصيل إلى المنزل', 'Home delivery')}
                    {data.deliveryContact?.phone
                      ? ` · \u2066${data.deliveryContact.phone}\u2069`
                      : ''}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={words(
                    'Modifier la livraison',
                    'تعديل التوصيل',
                    'Change the delivery',
                  )}
                  onPress={change}
                  hitSlop={12}
                >
                  <Text style={text.link}>{words('Modifier', 'تعديل', 'Change')}</Text>
                </Pressable>
              </View>
            </Card>
          ) : null}
          {data.sellers.map((seller) => (
            <Card key={seller.sellerId}>
              <View style={styles.shop}>
                <Ionicons name="storefront-outline" size={18} color={colors.muted} />
                <Text style={[text.heading, styles.grow]} numberOfLines={1}>
                  {seller.sellerName}
                </Text>
              </View>
              {seller.items.map((item) => {
                const title = localized(item.title, locale);
                const option = withPack(withVariant('', item.variantLabel), item.packSize, locale)
                  .replace(/^\s*—\s*/, '')
                  .trim();
                return (
                  <Fragment key={item.offerId}>
                    <View style={styles.row}>
                      <Photo uri={imageUri(item.imageUrl, 'small')} style={styles.photo} />
                      <View style={styles.grow}>
                        <Text style={styles.title} numberOfLines={2}>
                          {title}
                        </Text>
                        <Text style={text.muted}>
                          {option ? `${option} · ` : ''}× {item.quantity}
                        </Text>
                      </View>
                      <Text style={styles.price}>
                        {formatMoney(item.unitPriceMinor * item.quantity, locale)}
                      </Text>
                    </View>
                    {item.preorder ? <PreorderNote preorder={item.preorder} /> : null}
                  </Fragment>
                );
              })}
              <View style={[styles.row, styles.fee]}>
                <Text style={[text.muted, styles.grow]}>{t.review.shipping}</Text>
                <Text style={seller.shippingFeeMinor === 0 ? styles.free : text.muted}>
                  {seller.shippingFeeMinor === 0
                    ? words('Gratuite', 'مجانية', 'Free')
                    : formatMoney(seller.shippingFeeMinor, locale)}
                </Text>
              </View>
              <DiscountRow discount={seller.discount} />
              {seller.items.some((item) => !!item.preorder) && (
                <PreorderPayment
                  subtotalMinor={seller.totalMinor - seller.shippingFeeMinor}
                  shippingFeeMinor={seller.shippingFeeMinor}
                  depositMinor={requestedPreorderDepositMinor(
                    seller.items.map((item) => ({
                      lineSubtotalMinor: item.unitPriceMinor * item.quantity,
                      preorder: item.preorder,
                    })),
                    seller.totalMinor,
                  )}
                />
              )}
            </Card>
          ))}
          <Card>
            <View style={styles.row}>
              <Text style={[text.body, styles.grow]}>
                {words(`Articles (${pieces})`, `المنتجات (${pieces})`, `Items (${pieces})`)}
              </Text>
              <Text style={text.body}>{formatMoney(itemsMinor, locale)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={[text.body, styles.grow]}>{t.review.shipping}</Text>
              <Text style={text.body}>
                {shippingMinor === 0
                  ? words('Gratuite', 'مجانية', 'Free')
                  : formatMoney(shippingMinor, locale)}
              </Text>
            </View>
            <View style={[styles.row, styles.fee]}>
              <Text style={[text.heading, styles.grow]}>{t.review.total}</Text>
              <Text style={text.price}>{formatMoney(data.totalMinor, locale)}</Text>
            </View>
            <View style={styles.shop}>
              <Ionicons name="cash-outline" size={18} color={colors.muted} />
              <Text style={[text.muted, styles.grow]}>{live ? t.review.cod : t.review.test}</Text>
            </View>
            <Text style={text.muted}>
              {fill(t.review.validUntil, {
                time: formatTime(data.expiresAt, locale),
              })}
            </Text>
          </Card>
          {live ? (
            <View>
              <Checkbox
                checked={accepted}
                label={t.review.terms}
                onToggle={() => setAccepted(!accepted)}
              />
              <Pressable
                accessibilityRole="link"
                onPress={() =>
                  void WebBrowser.openBrowserAsync(webPage('/legal/conditions', locale))
                }
                hitSlop={8}
              >
                <Text style={text.link}>{t.review.readTerms}</Text>
              </Pressable>
            </View>
          ) : null}
          {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
          {failure === 'EMAIL_NOT_VERIFIED' ? (
            resent ? (
              <Notice tone="success">{t.account.resent}</Notice>
            ) : (
              <Button label={t.review.resend} variant="secondary" onPress={() => void resend()} />
            )
          ) : null}
          {failure === 'PHONE_NOT_VERIFIED' ? (
            <Button
              label={t.review.verifyPhone}
              variant="secondary"
              onPress={() => router.push('/phone')}
            />
          ) : null}
          {expired ? (
            <Button
              label={t.review.restart}
              variant="secondary"
              onPress={() => {
                router.dismissAll();
                router.navigate('/cart');
              }}
            />
          ) : placing ? (
            // While the order is sent: success is only shown by the order screen, once the
            // server has confirmed it.
            <View style={styles.placing}>
              <Fennou variant="checkout" size={88} />
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  grow: { flex: 1 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  photo: { width: 56, height: 56, borderRadius: 10, backgroundColor: colors.soft },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.ink },
  price: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.ink },
  fee: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  free: { fontSize: 14, fontWeight: '700', color: colors.olive },
  placing: { alignItems: 'center' },
  // The same bar as on the address page.
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  barText: { flex: 1, gap: 1 },
  barLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  barTotal: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: colors.ink },
  barButton: { minWidth: 150 },
});
