import { wayFeeMinor } from '@/lib/cart-delivery';
import { cartItemPrice } from '@/lib/packs';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';

import { pretty } from '@/components/commune-sheet';
import { DeliveryBox } from '@/components/delivery-box';
import type { Place } from '@/components/place-picker';
import { readOnly } from '@/lib/cart-choice';
import { PreorderPayment } from '@/components/preorder-payment';
import { requestedPreorderDepositMinor } from '@/lib/preorder';
import { Button, Card, Checkbox, Field, LoadState, Notice, Screen, text } from '@/components/ui';
import { api, errorCode } from '@/lib/api';
import { cartSavings } from '@/lib/promo-list';
import { useCart } from '@/lib/cart';
import type { SavedAddress } from '@/lib/collections';
import { contactErrors, emptyContact, joinName, nameOk, splitName } from '@/lib/contact';
import { fill, formatMoney, localized, normalizePhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useLibrary } from '@/lib/library';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors, radius } from '@/lib/theme';
import type {
  CatalogProduct,
  CheckoutQuote,
  CustomerCart,
  DeliveryContact,
  DeliveryDestination,
  Preorder,
  ShopDesks,
} from '@/lib/types';
import { useDeliveryFees } from '@/lib/use-delivery-fees';
import { courierChoicesOf, type ParcelChoice } from '@/components/courier-picker';
import { useRequest } from '@/lib/use-request';
import { ShopDeskPicker } from '@/components/shop-desk-picker';
import { deskChoicesFor, deskNotice, noOfficeNote } from '@/lib/shop-desks';

const TEST_GROUP = 'test';

export default function CheckoutScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const library = useLibrary();
  const cartState = useCart();
  const params = useLocalSearchParams<{
    preorderMin?: string;
    preorderMax?: string;
    destinationId?: string;
    /** Only these products of the cart are ordered: « Acheter », or the ticked ones. */
    only?: string;
  }>();
  const only = readOnly(params.only);
  const preorder =
    params.preorderMin && params.preorderMax
      ? { min: Number(params.preorderMin), max: Number(params.preorderMax) }
      : null;
  const [acceptPreorder, setAcceptPreorder] = useState(false);
  // Signed out: the email comes with the delivery details and creates the account.
  const guest = session.status !== 'signedIn';
  // 2 refused parcels in 90 days (owner, 2026-12-20): the shop will call before sending.
  const history = useRequest(guest ? null : 'delivery-history', () =>
    session.request<{ confirmByPhone: boolean; codBlocked: boolean }>(
      '/api/v1/account/phone/delivery-history',
    ),
  );
  const [email, setEmail] = useState('');
  // Optional (owner, 2026-12-18): without one the order is followed in the app and by its link.
  const emailValid = email.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const destinations = useRequest('destinations', () =>
    session.request<{ items: DeliveryDestination[] }>('/api/v1/delivery/destinations'),
  );
  const [selectedWilaya, setWilaya] = useState<Place | null>();
  const [selectedCommune, setCommune] = useState<Place | null>();
  const [contact, setContact] = useState<DeliveryContact>(emptyContact);
  // First and last name, both required (owner, 2026-12-20), sent as one delivery name.
  const [names, setNames] = useState({ first: '', last: '' });
  const setName = (part: 'first' | 'last') => (value: string) => {
    const next = { ...names, [part]: value };
    setNames(next);
    setContact((current) => ({ ...current, recipientName: joinName(next.first, next.last) }));
  };
  const [coupon, setCoupon] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const items = useMemo(() => destinations.data?.items ?? [], [destinations.data]);
  // Sellers in the cart, to show each one's delivery fee for the chosen commune.
  const sellerList = useRequest(
    `checkout-sellers-${guest ? 'guest' : 'account'}-${only?.join(',') ?? 'all'}`,
    async () => {
      const found = new Map<string, string>();
      // Each shop's items total, for its free shipping « dès X DA » (as on the website).
      const subtotal = new Map<string, number>();
      // What the promotions save, per shop (single pieces on promotion only, as in the cart).
      const saved = new Map<string, number>();
      const save = (sellerId: string, amount: number) =>
        saved.set(sellerId, (saved.get(sellerId) ?? 0) + amount);
      const paymentItems = new Map<
        string,
        { lineSubtotalMinor: number; preorder?: Preorder | null }[]
      >();
      const count = (sellerId: string, amount: number, preorder?: Preorder | null) => {
        subtotal.set(sellerId, (subtotal.get(sellerId) ?? 0) + amount);
        paymentItems.set(sellerId, [
          ...(paymentItems.get(sellerId) ?? []),
          { lineSubtotalMinor: amount, preorder },
        ]);
      };
      if (!guest) {
        const cart = await session.request<CustomerCart>('/api/v1/cart');
        for (const line of cart.items)
          if (line.offer && (!only || only.includes(line.offerId))) {
            found.set(line.offer.seller.id, line.offer.seller.name);
            count(line.offer.seller.id, line.lineSubtotalMinor ?? 0, line.offer.preorder);
            save(line.offer.seller.id, cartSavings([line]));
          }
      } else {
        const slugs = [...new Set(cartState.guestLines.map((line) => line.slug))];
        const products = await Promise.all(
          slugs.map((slug) =>
            api<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`).catch(
              () => null,
            ),
          ),
        );
        for (const offer of products.flatMap((product) => product?.offers ?? []))
          if (!only || only.includes(offer.id)) {
            const line = cartState.guestLines.find((item) => item.offerId === offer.id);
            if (!line) continue;
            found.set(offer.seller.id, offer.seller.name);
            count(
              offer.seller.id,
              (cartItemPrice(offer, line.packSize ?? 1) ?? 0) * line.quantity,
              offer.preorder,
            );
            save(
              offer.seller.id,
              cartSavings([
                {
                  quantity: line.quantity,
                  packSize: line.packSize ?? 1,
                  itemPriceMinor: cartItemPrice(offer, line.packSize ?? 1),
                  state: 'AVAILABLE',
                  offer,
                },
              ]),
            );
          }
      }
      return [...found].map(([id, name]) => ({
        id,
        name,
        subtotalMinor: subtotal.get(id) ?? 0,
        hasPreorder: (paymentItems.get(id) ?? []).some((item) => !!item.preorder),
        depositMinor: requestedPreorderDepositMinor(paymentItems.get(id) ?? []),
        lines: (paymentItems.get(id) ?? []).length,
        savedMinor: saved.get(id) ?? 0,
      }));
    },
  );

  const savedMinor = (sellerList.data ?? []).reduce((sum, seller) => sum + seller.savedMinor, 0);

  const wilayas = useMemo(() => {
    const byId = new Map<string, Place & { code: string }>();
    for (const d of items) {
      if (d.wilaya) {
        byId.set(d.wilaya.id, {
          id: d.wilaya.id,
          code: d.wilaya.code,
          label: `${d.wilaya.code} — ${localized(d.wilaya.name, locale)}`,
        });
      }
    }
    const list: Place[] = [...byId.values()].sort((a, b) => a.code.localeCompare(b.code));
    if (items.some((d) => !d.wilaya)) list.push({ id: TEST_GROUP, label: t.checkout.testPlaces });
    return list;
  }, [items, locale, t]);
  // Resolve the cart's initial selection from the live register. Once edited, even a null
  // selection belongs to the user and must not be overwritten when data reloads.
  const initialDestination = items.find((item) => item.id === params.destinationId);
  const wilaya =
    selectedWilaya !== undefined
      ? selectedWilaya
      : initialDestination
        ? (wilayas.find((item) => item.id === (initialDestination.wilaya?.id ?? TEST_GROUP)) ??
          null)
        : null;
  const commune =
    selectedCommune !== undefined
      ? selectedCommune
      : initialDestination
        ? { id: initialDestination.id, label: localized(initialDestination.name, locale) }
        : null;
  const sellerIds = useMemo(
    () => (sellerList.data ?? []).map((seller) => seller.id),
    [sellerList.data],
  );
  const fees = useDeliveryFees(commune?.id ?? null, sellerIds, sellerIds.join(','), 0);
  const currentFees = commune ? fees.items : undefined;
  // The last delivery way is chosen again (owner, 2026-12-18) where the shops offer it.
  const [mode, setMode] = useState<'HOME' | 'STOP_DESK'>(library.delivery?.mode ?? 'HOME');
  const feeOf = (sellerId: string) => currentFees?.find((fee) => fee.sellerId === sellerId);
  const homeBlocked = currentFees?.some((fee) => !fee.available) ?? false;
  // Stop desk is offered for the order only if every seller of the cart offers it.
  const stopDeskOffered =
    currentFees !== undefined &&
    sellerIds.length > 0 &&
    sellerIds.every((id) => typeof feeOf(id)?.stopDeskFeeMinor === 'number');
  // The shop's own Yalidine offices (livraison simple, 2026-12-22): the customer picks one.
  // Both kept per commune: another commune starts with no list read and no office picked.
  const deskCommune = commune?.id ?? '';
  const [deskRead, setDeskRead] = useState<Readonly<Record<string, ShopDesks>>>({});
  const [deskPicks, setDeskPicks] = useState<{
    commune: string;
    desks: Readonly<Record<string, string>>;
  }>({ commune: '', desks: {} });
  const deskLists: Readonly<Record<string, ShopDesks | undefined>> = Object.fromEntries(
    sellerIds.map((id) => [id, deskRead[`${id}:${deskCommune}`]]),
  );
  const pickedDesks = deskPicks.commune === deskCommune ? deskPicks.desks : {};
  // A shop on Yalidine without any office in the wilaya: home delivery only.
  const noDesk = sellerIds.some(
    (id) => deskLists[id]?.connected === true && deskLists[id]?.scope === 'NONE',
  );
  const chosenMode =
    stopDeskOffered && !noDesk && (homeBlocked || mode === 'STOP_DESK') ? 'STOP_DESK' : 'HOME';
  const deskMissing =
    chosenMode === 'STOP_DESK' &&
    sellerIds.some((id) => deskLists[id]?.connected === true && !pickedDesks[id]);
  // Each shop's parcel: its own delivery (mode above) or one of Atlas DZ's couriers.
  // Clients only pick home or office (owner, 2026-12-12): the shop picks the courier.
  const parcels: Readonly<Record<string, ParcelChoice>> = {};
  // A shop's fee for one way of delivery, free once its items reach its free-shipping amount
  // (the quote applies it too; owner, 2026-12-17).
  const shopFeeFor = useCallback(
    (sellerId: string, way: 'HOME' | 'STOP_DESK'): number | null =>
      wayFeeMinor(
        currentFees?.find((item) => item.sellerId === sellerId),
        sellerList.data?.find((seller) => seller.id === sellerId)?.subtotalMinor ?? 0,
        way,
      ),
    [currentFees, sellerList.data],
  );
  const shopFee = useCallback(
    (sellerId: string) => shopFeeFor(sellerId, chosenMode),
    [shopFeeFor, chosenMode],
  );
  const modeTotal = (way: 'HOME' | 'STOP_DESK') =>
    sellerIds.reduce((sum, id) => sum + (shopFeeFor(id, way) ?? 0), 0);
  // Free at the office: the home price shown is the difference (owner, 2026-12-24).
  const onlyDifference = sellerIds.some((id) => {
    const home = shopFeeFor(id, 'HOME');
    const usual = currentFees?.find((item) => item.sellerId === id)?.shippingFeeMinor ?? null;
    return home !== null && usual !== null && home > 0 && home < usual;
  });
  const freeWord = locale === 'ar' ? 'مجاني' : locale === 'en' ? 'Free' : 'Gratuite';
  const priceOrFree = (amount: number) => (amount === 0 ? freeWord : formatMoney(amount, locale));
  const [noteOpen, setNoteOpen] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  // Blocked: a parcel with no way to travel, or an office chosen without a desk.
  const blocked =
    currentFees !== undefined &&
    sellerIds.some((id) => {
      const choice = parcels[id];
      if (choice?.kind === 'COURIER')
        return choice.option.mode === 'DESK' && choice.deskId === null;
      return shopFee(id) === null;
    });
  const wilayaName = wilaya?.label.replace(/^\d+ — /, '') ?? '';

  // Only addresses whose commune still exists are offered.
  const saved = library.addresses.filter((address) =>
    items.some((d) => d.id === address.destinationId),
  );
  function applyAddress(address: SavedAddress) {
    setContact(address.contact);
    setNames(splitName(address.contact.recipientName));
    setWilaya(wilayas.find((w) => w.id === address.wilayaId) ?? null);
    setCommune({ id: address.destinationId, label: address.destinationLabel });
    if (address.deliveryMode) setMode(address.deliveryMode);
  }

  // The latest used address fills the whole form, once (owner, 2026-12-19: always the last one),
  // unless the customer already picked a commune or typed a name or phone.
  const [prefilled, setPrefilled] = useState(false);
  if (!prefilled && saved.length > 0) {
    setPrefilled(true);
    const last = saved[0];
    if (
      last &&
      selectedCommune === undefined &&
      !contact.recipientName.trim() &&
      !contact.phone.trim()
    )
      applyAddress(last);
  }

  // Remember the commune and the way for the next order.
  const { rememberDelivery } = library;
  const communeId = commune?.id ?? null;
  const wilayaKey = wilaya?.id ?? null;
  useEffect(() => {
    if (communeId) rememberDelivery({ destinationId: communeId, wilayaId: wilayaKey, mode });
  }, [communeId, wilayaKey, mode, rememberDelivery]);

  const errors = contactErrors(contact);
  if (!nameOk(names.first) || !nameOk(names.last)) errors.add('recipientName');
  const set = (key: keyof DeliveryContact) => (value: string) =>
    setContact((current) => ({ ...current, [key]: value }));

  async function submit() {
    setShowErrors(true);
    if (errors.size > 0 || commune === null || wilaya === null || (guest && !emailValid)) return;
    if (preorder && !acceptPreorder) {
      setFailure('PREORDER_ACCEPTANCE_REQUIRED');
      return;
    }
    setSubmitting(true);
    setFailure(null);
    try {
      let cart: CustomerCart | null = null;
      if (guest) {
        try {
          await session.signInGuest(email.trim() || null, locale);
        } catch (error) {
          setFailure(errorCode(error) === 'ACCOUNT_CONFLICT' ? 'GUEST_EXISTS' : errorCode(error));
          return;
        }
        cart = await cartState.mergeGuest();
      }
      cart ??= await session.request<CustomerCart>('/api/v1/cart');
      const deliveryContact = {
        recipientName: contact.recipientName.trim(),
        phone: normalizePhone(contact.phone),
        ...(contact.addressLine?.trim() ? { addressLine: contact.addressLine.trim() } : {}),
        ...(contact.city?.trim() ? { city: contact.city.trim() } : {}),
        ...(contact.note?.trim() ? { note: contact.note.trim() } : {}),
      };
      const code = coupon.trim().toUpperCase();
      const quote = await session.request<CheckoutQuote>('/api/v1/checkout/quotes', {
        body: {
          expectedCartVersion: cart.version,
          destinationId: commune.id,
          deliveryContact,
          ...(code ? { couponCodes: [code] } : {}),
          ...(only ? { onlyOfferIds: only } : {}),
          ...(acceptPreorder ? { acceptPreorder: true } : {}),
          // The API prices it again and refuses it where a seller does not offer it.
          ...(chosenMode === 'STOP_DESK' ? { deliveryMode: 'STOP_DESK' } : {}),
          // Atlas DZ's couriers, priced again by the API (office checked there too).
          ...(courierChoicesOf(parcels).length > 0
            ? { courierChoices: courierChoicesOf(parcels) }
            : {}),
          // The office picked per shop, checked again with the shop's courier by the API.
          ...(chosenMode === 'STOP_DESK' && deskChoicesFor(pickedDesks, sellerIds).length > 0
            ? { deskChoices: deskChoicesFor(pickedDesks, sellerIds) }
            : {}),
        },
      });
      // WhatsApp updates on for every order (owner, 2026-12-22).
      await session
        .request('/api/v1/account/whatsapp', { method: 'POST', body: { optedIn: true } })
        .catch(() => undefined);
      library.rememberAddress({
        contact: deliveryContact,
        destinationId: commune.id,
        destinationLabel: commune.label,
        wilayaId: wilaya.id,
      });
      router.replace(`/checkout/${quote.id}`);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setSubmitting(false);
    }
  }

  const itemsMinor = (sellerList.data ?? []).reduce((sum, seller) => sum + seller.subtotalMinor, 0);
  const deliveryMinor = currentFees && !blocked ? modeTotal(chosenMode) : null;
  return (
    <Screen
      footer={
        destinations.data ? (
          <View style={styles.bar}>
            <View style={styles.barText}>
              <Text style={styles.barLabel} numberOfLines={1}>
                {deliveryMinor === null
                  ? say(locale, ['Articles', 'المنتجات', 'Items'])
                  : say(locale, [
                      'À payer à la réception',
                      'تدفع عند الاستلام',
                      'To pay on delivery',
                    ])}
              </Text>
              <Text style={styles.barTotal} numberOfLines={1} adjustsFontSizeToFit>
                {formatMoney(itemsMinor + (deliveryMinor ?? 0), locale)}
              </Text>
            </View>
            <View style={styles.barButton}>
              <Button
                variant="strong"
                label={t.checkout.continue}
                busy={submitting}
                disabled={blocked || deskMissing}
                onPress={() => void submit()}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      <LoadState
        loading={destinations.loading && !destinations.data}
        error={destinations.data ? undefined : destinations.error}
        onRetry={() => void destinations.reload()}
      />
      {destinations.data ? (
        <>
          {items.length === 0 ? <Notice>{t.checkout.noPlaces}</Notice> : null}
          {history.data?.confirmByPhone && !history.data.codBlocked ? (
            <Notice>
              {say(locale, [
                'La boutique vous appellera pour confirmer cette commande avant de l’envoyer.',
                'سيتصل بك المتجر لتأكيد هذا الطلب قبل إرساله.',
                'The shop will call you to confirm this order before sending it.',
              ])}
            </Notice>
          ) : null}
          <Step n={1} title={say(locale, ['Livraison', 'التوصيل', 'Delivery'])} />
          <DeliveryBox
            place={
              commune
                ? [...new Set([pretty(commune.label), pretty(wilayaName)])]
                    .filter(Boolean)
                    .join(', ')
                : null
            }
            loading={fees.loading || (sellerList.loading && !sellerList.data)}
            failed={!!fees.error}
            ways={[
              {
                way: 'STOP_DESK',
                feeMinor: stopDeskOffered && !noDesk ? modeTotal('STOP_DESK') : null,
                note: noDesk ? deskNotice('NONE', '', wilayaName, locale) : null,
              },
              {
                way: 'HOME',
                feeMinor: currentFees && !homeBlocked ? modeTotal('HOME') : null,
                note: onlyDifference
                  ? say(locale, [
                      'Vous payez seulement la différence.',
                      'تدفع الفرق فقط.',
                      'You pay only the difference.',
                    ])
                  : null,
              },
            ]}
            value={chosenMode}
            onWay={setMode}
            onPlace={(nextWilaya, nextCommune) => {
              setWilaya(nextWilaya);
              setCommune(nextCommune);
            }}
            onRetry={fees.reload}
          />
          {commune && currentFees ? (
            <>
              {blocked ? <Notice tone="error">{t.checkout.blocked}</Notice> : null}
              {deskMissing ? (
                <Text style={styles.deskAsk}>
                  {say(locale, ['Choisissez votre bureau :', 'اختر مكتبك:', 'Choose your office:'])}
                </Text>
              ) : null}
              {stopDeskOffered && commune
                ? (sellerList.data ?? []).map((seller) => (
                    <View
                      key={seller.id}
                      style={chosenMode === 'STOP_DESK' ? undefined : styles.hidden}
                    >
                      <ShopDeskPicker
                        sellerId={seller.id}
                        title={sellerIds.length > 1 ? seller.name : null}
                        destinationId={commune.id}
                        commune={commune.label}
                        wilaya={wilayaName}
                        locale={locale}
                        value={pickedDesks[seller.id]}
                        onChange={(deskId) =>
                          setDeskPicks({
                            commune: deskCommune,
                            desks: { ...pickedDesks, [seller.id]: deskId },
                          })
                        }
                        onLoaded={(found) =>
                          setDeskRead((all) => ({
                            ...all,
                            [`${seller.id}:${commune.id}`]: found,
                          }))
                        }
                      />
                    </View>
                  ))
                : null}
              {!stopDeskOffered && currentFees
                ? ((why) => (why ? <Text style={text.muted}>{why}</Text> : null))(
                    noOfficeNote(
                      (sellerList.data ?? [])
                        .filter((seller) => typeof feeOf(seller.id)?.stopDeskFeeMinor !== 'number')
                        .map((seller) => seller.name),
                      locale,
                    ),
                  )
                : null}
              {chosenMode === 'STOP_DESK' && sellerIds.some((id) => !deskLists[id]?.connected) ? (
                <Text style={text.muted}>{t.checkout.stopDeskHint}</Text>
              ) : null}
            </>
          ) : null}
          <Step n={2} title={t.checkout.contact} />
          {saved.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {saved.map((address) => (
                <Pressable
                  key={`${address.destinationId}-${address.contact.phone}-${address.contact.addressLine}`}
                  accessibilityRole="button"
                  onPress={() => applyAddress(address)}
                  style={styles.chip}
                >
                  <Text style={styles.chipTitle} numberOfLines={1}>
                    {address.contact.recipientName}
                  </Text>
                  <Text style={styles.chipText} numberOfLines={1}>
                    {address.contact.addressLine
                      ? `${address.contact.addressLine}, ${address.destinationLabel}`
                      : address.destinationLabel}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <Card>
            {guest ? (
              <Field
                label={t.checkout.email}
                hint={t.checkout.emailHint}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                error={showErrors && !emailValid}
              />
            ) : null}
            <View style={styles.nameRow}>
              <View style={styles.namePart}>
                <Field
                  label={say(locale, ['Prénom', 'الاسم', 'First name'])}
                  value={names.first}
                  onChangeText={setName('first')}
                  autoComplete="given-name"
                  textContentType="givenName"
                  error={showErrors && !nameOk(names.first)}
                />
              </View>
              <View style={styles.namePart}>
                <Field
                  label={say(locale, ['Nom', 'اللقب', 'Last name'])}
                  value={names.last}
                  onChangeText={setName('last')}
                  autoComplete="family-name"
                  textContentType="familyName"
                  error={showErrors && !nameOk(names.last)}
                />
              </View>
            </View>
            <Field
              label={t.checkout.phone}
              hint={t.checkout.phoneHint}
              value={contact.phone}
              onChangeText={set('phone')}
              keyboardType="phone-pad"
              autoComplete="tel"
              error={showErrors && errors.has('phone')}
            />
            {/* Address and city dropped (owner, 2026-12-18): the commune is enough, like the site. */}
            {couponOpen || coupon !== '' ? (
              <Field
                label={t.checkout.coupon}
                hint={t.checkout.couponHint}
                value={coupon}
                onChangeText={setCoupon}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={20}
                error={coupon.trim() !== '' && !/^[A-Za-z0-9]{4,20}$/.test(coupon.trim())}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCouponOpen(true)}
                style={styles.noteToggle}
              >
                <Text style={styles.noteToggleText}>+ {t.checkout.coupon}</Text>
              </Pressable>
            )}
            {/* WhatsApp updates on for every order (owner, 2026-12-22): the customer is told here. */}
            <Text style={text.muted}>
              {locale === 'ar'
                ? 'متابعة الطلب عبر واتساب على هذا الرقم.'
                : locale === 'en'
                  ? 'Order updates on WhatsApp at this number.'
                  : 'Suivi de la commande par WhatsApp à ce numéro.'}
            </Text>
            {noteOpen || contact.note ? (
              <Field
                label={t.checkout.note}
                hint={t.checkout.noteHint}
                value={contact.note ?? ''}
                onChangeText={set('note')}
                maxLength={200}
                error={showErrors && errors.has('note')}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => setNoteOpen(true)}
                style={styles.noteToggle}
              >
                <Text style={styles.noteToggleText}>
                  {locale === 'ar'
                    ? '+ إضافة ملاحظة لعامل التوصيل'
                    : locale === 'en'
                      ? '+ Add a note for the courier'
                      : '+ Ajouter une note pour le livreur'}
                </Text>
              </Pressable>
            )}
          </Card>
          <Step n={3} title={say(locale, ['Récapitulatif', 'الملخص', 'Summary'])} />
          <View style={styles.sums}>
            {(sellerList.data ?? []).map((seller) => (
              <View key={seller.id} style={styles.feeRow}>
                <Text style={styles.feeSeller} numberOfLines={1}>
                  {seller.name}
                  <Text style={text.muted}>
                    {' · '}
                    {say(locale, [
                      seller.lines > 1 ? `${seller.lines} produits` : '1 produit',
                      seller.lines === 1 ? 'منتج واحد' : `${seller.lines} منتجات`,
                      seller.lines > 1 ? `${seller.lines} products` : '1 product',
                    ])}
                  </Text>
                </Text>
                <Text style={styles.feeValue}>{formatMoney(seller.subtotalMinor, locale)}</Text>
              </View>
            ))}
            <View style={styles.feeRow}>
              <Text style={styles.feeSeller}>
                {say(locale, ['Livraison', 'التوصيل', 'Delivery'])}
              </Text>
              <Text style={[styles.feeValue, deliveryMinor === 0 && styles.free]}>
                {deliveryMinor === null
                  ? say(locale, ['À calculer', 'لم تحسب بعد', 'To work out'])
                  : priceOrFree(deliveryMinor)}
              </Text>
            </View>
            {savedMinor > 0 ? (
              <View style={styles.feeRow}>
                <Text style={styles.feeSeller}>
                  {say(locale, ['Vous économisez', 'توفّر', 'You save'])}
                </Text>
                <Text style={[styles.feeValue, styles.free]}>
                  {formatMoney(savedMinor, locale)}
                </Text>
              </View>
            ) : null}
            {(sellerList.data ?? [])
              .filter((seller) => seller.hasPreorder)
              .map((seller) => (
                <PreorderPayment
                  key={seller.id}
                  subtotalMinor={seller.subtotalMinor}
                  shippingFeeMinor={shopFee(seller.id)}
                  depositMinor={seller.depositMinor}
                />
              ))}
          </View>
          {preorder ? (
            <Checkbox
              checked={acceptPreorder}
              label={fill(t.preorder.accept, { min: preorder.min, max: preorder.max })}
              onToggle={() => setAcceptPreorder((value) => !value)}
            />
          ) : null}
          {showErrors && (errors.size > 0 || commune === null || (guest && !emailValid)) ? (
            <Notice tone="error">{t.checkout.invalid}</Notice>
          ) : null}
          {failure === 'GUEST_EXISTS' ? (
            <>
              <Notice tone="error">{t.checkout.guestExists}</Notice>
              <Button
                label={t.common.signIn}
                variant="secondary"
                onPress={() => router.push('/login')}
              />
            </>
          ) : failure ? (
            <Notice tone="error">{errorMessage(t, failure)}</Notice>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Step({ n, title }: { readonly n: number; readonly title: string }) {
  return (
    <View style={styles.step} accessibilityRole="header">
      <View style={styles.stepDot}>
        <Text style={styles.stepNumber}>{n}</Text>
      </View>
      <Text style={text.heading}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navy,
  },
  stepNumber: { fontSize: 14, fontWeight: '800', color: colors.amber },
  deskAsk: { fontSize: 15, fontWeight: '800', color: colors.ink },
  sums: { gap: 8, padding: 16, borderRadius: 20, backgroundColor: colors.card },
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
  nameRow: { flexDirection: 'row', gap: 10 },
  namePart: { flex: 1 },
  feeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 28,
    alignItems: 'center',
  },
  feeSeller: { flex: 1, fontSize: 15, color: colors.ink },
  feeValue: { fontSize: 15, fontWeight: '800', color: colors.ink },
  chips: { gap: 10, paddingVertical: 2 },
  hidden: { display: 'none' },
  free: { color: colors.success },
  noteToggle: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  noteToggleText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  chip: {
    width: 220,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 12,
    gap: 2,
  },
  chipTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  chipText: { fontSize: 13, color: colors.muted },
});
