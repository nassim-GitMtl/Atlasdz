import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PlacePicker } from '@/components/place-picker';
import { ShopProductPicker, Thumb } from '@/components/shop-product-picker';
import { Text } from '@/components/text';
import { Button, Card, Field, Notice, Section, Segmented, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars, withPack, withVariant } from '@/lib/collections';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import {
  cleanPhone,
  EDIT_REASONS,
  orderTotals,
  SHOP_SOURCES,
  stockChange,
  type DeliveryPlace,
  type ShopDiscount,
  type ShopLine,
  type ShopOrderOffer,
} from '@/lib/shop-order';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { DeliveryContact, OrderEditReason, SellerOrder, ShopOrderSource } from '@/lib/types';

/** The order being edited, as the form starts it. */
export interface EditedOrder {
  readonly id: string;
  readonly version: number;
  readonly lines: readonly ShopLine[];
  /** Names of the order's products, for lines no longer on sale. */
  readonly titles: Readonly<Record<string, string>>;
  readonly discount: ShopDiscount;
  readonly feeMinor: number;
  readonly totalMinor: number;
  readonly contact: DeliveryContact;
  readonly placeName: string;
  readonly itemsEditable: boolean;
}

interface Line {
  readonly offerId: string;
  readonly packSize: number;
  readonly quantity: number;
  readonly price: string;
  readonly removed: boolean;
  readonly added: boolean;
}

/**
 * « Nouvelle commande » and « Modifier la commande » in the shop's app (owner, 2026-12-22,
 * canvas WtQkxBs8XARXud9ALwRAL2, artboards AppNew and AppEdit): the same rules as Seller Center.
 */
export function ShopOrderForm({
  offers,
  places = [],
  order,
}: {
  readonly offers: readonly ShopOrderOffer[];
  readonly places?: readonly DeliveryPlace[];
  readonly order?: EditedOrder;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const [source, setSource] = useState<ShopOrderSource>('PHONE');
  const [name, setName] = useState(order?.contact.recipientName ?? '');
  const [phone, setPhone] = useState(order?.contact.phone ?? '');
  const [address, setAddress] = useState(order?.contact.addressLine ?? '');
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [mode, setMode] = useState<'HOME' | 'STOP_DESK'>('HOME');
  const [lines, setLines] = useState<Line[]>(
    (order?.lines ?? []).map((line) => ({
      offerId: line.offerId,
      packSize: line.packSize,
      quantity: line.quantity,
      price: dinarsText(line.unitPriceMinor),
      removed: false,
      added: false,
    })),
  );
  const [discountKind, setDiscountKind] = useState<'AMOUNT' | 'PERCENT'>(
    order?.discount?.kind ?? 'AMOUNT',
  );
  const [discountText, setDiscountText] = useState(
    order?.discount
      ? order.discount.kind === 'AMOUNT'
        ? dinarsText(order.discount.value)
        : String(order.discount.value)
      : '',
  );
  const [feeText, setFeeText] = useState(order ? dinarsText(order.feeMinor) : '');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<OrderEditReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const editing = order !== undefined;
  const itemsOpen = !order || order.itemsEditable;
  const place = places.find((p) => p.id === placeId) ?? null;
  const offer = (id: string) => offers.find((o) => o.id === id);
  const title = (line: { offerId: string; packSize: number }) => {
    const found = offer(line.offerId);
    return withPack(
      withVariant(found?.title ?? order?.titles[line.offerId] ?? '—', found?.variantLabel),
      line.packSize,
      locale,
    );
  };
  const unitPrice = (o: ShopOrderOffer, packSize: number) =>
    packSize === 1 ? o.priceMinor : (o.packs.find((p) => p.size === packSize)?.priceMinor ?? 0);
  const formats = (o: ShopOrderOffer) => [
    ...(o.sellsUnit ? [1] : []),
    ...o.packs.map((p) => p.size),
  ];

  function choosePlace(id: string) {
    const next = places.find((p) => p.id === id);
    setPlaceId(id);
    if (!next) return;
    const nextMode = next.homeMinor === null ? 'STOP_DESK' : mode;
    const fee = nextMode === 'HOME' ? next.homeMinor : next.deskMinor;
    setMode(fee === null ? 'HOME' : nextMode);
    setFeeText(dinarsText(fee ?? next.homeMinor ?? 0));
  }
  function chooseMode(next: 'HOME' | 'STOP_DESK') {
    setMode(next);
    const fee = next === 'HOME' ? place?.homeMinor : place?.deskMinor;
    if (fee !== null && fee !== undefined) setFeeText(dinarsText(fee));
  }
  function addOffer(id: string, packSize: number, quantity: number) {
    const o = offer(id);
    if (!o) return;
    const existing = lines.find((line) => line.offerId === id);
    if (existing) {
      // The same option again: back on the order, with this format and the quantities added.
      const sameFormat = !existing.removed && existing.packSize === packSize;
      change(id, {
        removed: false,
        packSize,
        quantity: Math.min(99, sameFormat ? existing.quantity + quantity : quantity),
        price: sameFormat ? existing.price : dinarsText(unitPrice(o, packSize)),
      });
      return;
    }
    setLines([
      ...lines,
      {
        offerId: id,
        packSize,
        quantity,
        price: dinarsText(unitPrice(o, packSize)),
        removed: false,
        added: editing,
      },
    ]);
  }
  const change = (id: string, patch: Partial<Line>) =>
    setLines(lines.map((line) => (line.offerId === id ? { ...line, ...patch } : line)));
  function step(line: Line, by: number) {
    const quantity = line.quantity + by;
    if (quantity < 1) {
      if (line.added || !editing) setLines(lines.filter((l) => l.offerId !== line.offerId));
      else change(line.offerId, { removed: true });
      return;
    }
    if (quantity <= 99) change(line.offerId, { quantity });
  }

  // Parsed values: null where something typed is not valid.
  const kept = lines.filter((line) => !line.removed);
  const parsed: (ShopLine | null)[] = kept.map((line) => {
    const unitPriceMinor = parseDinars(line.price);
    return unitPriceMinor === null || unitPriceMinor < 100
      ? null
      : {
          offerId: line.offerId,
          packSize: line.packSize,
          quantity: line.quantity,
          unitPriceMinor,
        };
  });
  const goodLines = parsed.filter((line): line is ShopLine => line !== null);
  const discountValue =
    discountText.trim() === ''
      ? 0
      : discountKind === 'AMOUNT'
        ? parseDinars(discountText)
        : /^\d{1,2}$/.test(discountText.trim())
          ? Number(discountText.trim())
          : null;
  const discount: ShopDiscount =
    discountValue === null || discountValue === 0
      ? null
      : { kind: discountKind, value: discountValue };
  const feeMinor = feeText.trim() === '' ? 0 : parseDinars(feeText);
  const totals = orderTotals(goodLines, discount, feeMinor ?? 0);
  const phoneClean = cleanPhone(phone);

  const problem = (() => {
    if (name.trim().length < 2) return say('Nom du client', 'اسم الزبون', 'Client name');
    if (!/^\+?[0-9]{7,15}$/.test(phoneClean))
      return say('Téléphone valide', 'رقم هاتف صحيح', 'A valid phone');
    if (address.trim().length > 0 && address.trim().length < 5)
      return say(
        'Adresse (5 caractères min.)',
        'العنوان (5 أحرف على الأقل)',
        'Address (5+ characters)',
      );
    if (!editing && !place) return say('Commune', 'البلدية', 'Commune');
    if (itemsOpen) {
      if (kept.length === 0)
        return say('Au moins un produit', 'منتج واحد على الأقل', 'At least one product');
      if (goodLines.length !== kept.length)
        return say('Prix des produits (1 DA min.)', 'أسعار المنتجات', 'Product prices');
      if (discountValue === null || (discountKind === 'PERCENT' && (discountValue ?? 0) > 90))
        return say(
          'Remise (DA, ou 1 à 90 %)',
          'الخصم (دج، أو 1 إلى 90 %)',
          'Discount (DA, or 1 to 90 %)',
        );
      if (discountKind === 'AMOUNT' && discountValue > 0 && discountValue < 100)
        return say('Remise (1 DA min.)', 'الخصم (1 دج على الأقل)', 'Discount (1 DA min.)');
      if (feeMinor === null) return say('Livraison (DA)', 'التوصيل (دج)', 'Delivery (DA)');
    }
    if (editing && !reason)
      return say('Raison de la modification', 'سبب التعديل', 'Reason for the change');
    return null;
  })();

  const items = goodLines.map((line) => ({
    offerId: line.offerId,
    quantity: line.quantity,
    unitPriceMinor: line.unitPriceMinor,
    ...(line.packSize > 1 ? { packSize: line.packSize } : {}),
  }));
  const discountInput = discount
    ? discount.kind === 'PERCENT'
      ? { kind: 'PERCENT' as const, percentOff: discount.value }
      : { kind: 'AMOUNT' as const, amountMinor: discount.value }
    : null;
  const contact = {
    recipientName: name.trim(),
    phone: phoneClean,
    ...(address.trim().length >= 5 ? { addressLine: address.trim() } : {}),
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const edit = order
    ? {
        expectedVersion: order.version,
        reason: reason ?? 'OTHER',
        ...(order.itemsEditable && !same(order.lines, goodLines) ? { items } : {}),
        ...(order.itemsEditable && !same(order.discount, discount)
          ? { discount: discountInput }
          : {}),
        ...(order.itemsEditable && feeMinor !== null && feeMinor !== order.feeMinor
          ? { shippingFeeMinor: feeMinor }
          : {}),
        ...(contact.recipientName !== order.contact.recipientName ||
        contact.phone !== order.contact.phone ||
        (contact.addressLine ?? '') !== (order.contact.addressLine ?? '')
          ? {
              contact: { ...order.contact, ...contact },
            }
          : {}),
      }
    : null;
  const changed = !edit || Object.keys(edit).some((k) => k !== 'expectedVersion' && k !== 'reason');
  const stock = order ? stockChange(order.lines, goodLines) : [];

  async function submit() {
    if (problem || !changed) return;
    setBusy(true);
    setFailure(null);
    try {
      const saved = order
        ? await session.request<SellerOrder>(
            `/api/v1/seller/orders/${encodeURIComponent(order.id)}/edit`,
            { body: edit },
          )
        : await session.request<SellerOrder>('/api/v1/seller/orders', {
            body: {
              source,
              contact,
              destinationId: placeId,
              deliveryMode: mode,
              items,
              ...(discountInput ? { discount: discountInput } : {}),
              ...(feeMinor === null ? {} : { shippingFeeMinor: feeMinor }),
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          });
      if (order) router.back();
      else router.replace(`/seller/order/${saved.id}`);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  const failureText = (code: string) => {
    switch (code) {
      case 'ORDER_STOCK_INSUFFICIENT':
        return say(
          'Stock insuffisant pour un des produits : baissez la quantité ou mettez le stock à jour.',
          'المخزون غير كافٍ لأحد المنتجات: قلّل الكمية أو حدّث المخزون.',
          'Not enough stock for one of the products: lower the quantity or update the stock.',
        );
      case 'ORDER_OFFER_UNAVAILABLE':
        return say(
          'Un des produits n’est plus en vente (ou ce pack n’existe plus).',
          'أحد المنتجات لم يعد معروضًا للبيع (أو هذه الحزمة لم تعد موجودة).',
          'One of the products is no longer on sale (or that pack no longer exists).',
        );
      case 'ORDER_EDIT_CLOSED':
        return say(
          'La commande est expédiée : seuls l’adresse et le téléphone peuvent encore changer.',
          'تم شحن الطلب: يمكن تغيير العنوان والهاتف فقط.',
          'The order has shipped: only the address and phone can still change.',
        );
      default:
        return errorMessage(t, code);
    }
  };

  const sourceLabel: Record<ShopOrderSource, string> = {
    PHONE: say('Téléphone', 'هاتف', 'Phone'),
    WHATSAPP: 'WhatsApp',
    INSTAGRAM: 'Instagram',
    FACEBOOK: 'Facebook',
    STORE: say('Boutique', 'المحل', 'In shop'),
  };
  const reasonLabel: Record<OrderEditReason, string> = {
    CUSTOMER_REQUEST: say('Demande du client', 'طلب الزبون', 'Customer request'),
    OUT_OF_STOCK: say('Produit épuisé', 'منتج نفد', 'Out of stock'),
    GOODWILL: say('Geste commercial', 'بادرة تجارية', 'Goodwill gesture'),
    CORRECTION: say('Correction', 'تصحيح', 'Correction'),
    OTHER: say('Autre', 'أخرى', 'Other'),
  };

  return (
    <>
      {editing ? (
        <Notice>
          {say(
            'Le client verra la nouvelle version et recevra une notification.',
            'سيرى الزبون النسخة الجديدة وسيصله إشعار.',
            'The client will see the new version and get a notification.',
          )}
        </Notice>
      ) : null}
      {!editing ? (
        <Section title={say('Vente reçue par', 'البيع عبر', 'Sale received by')}>
          <Card>
            <View style={styles.wrap}>
              {SHOP_SOURCES.map((s) => (
                <Chip
                  key={s}
                  label={sourceLabel[s]}
                  on={source === s}
                  onPress={() => setSource(s)}
                />
              ))}
            </View>
          </Card>
        </Section>
      ) : null}
      <Section title={say('Client', 'الزبون', 'Client')}>
        <Card>
          <Field
            label={say('Prénom Nom', 'الاسم واللقب', 'Full name')}
            value={name}
            onChangeText={setName}
          />
          <Field
            label={say('Téléphone', 'الهاتف', 'Phone')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
          {editing ? (
            order.placeName ? (
              <Text style={text.muted}>{order.placeName}</Text>
            ) : null
          ) : (
            <>
              <PlacePicker
                label={say('Commune', 'البلدية', 'Commune')}
                value={place ? { id: place.id, label: `${place.name} · ${place.wilaya}` } : null}
                places={places.map((p) => ({ id: p.id, label: `${p.name} · ${p.wilaya}` }))}
                onChange={(p) => choosePlace(p.id)}
              />
              {place && place.homeMinor !== null && place.deskMinor !== null ? (
                <Segmented<'HOME' | 'STOP_DESK'>
                  options={[
                    ['HOME', say('À domicile', 'إلى المنزل', 'To the door')],
                    ['STOP_DESK', say('Au bureau', 'في المكتب', 'At the office')],
                  ]}
                  value={mode}
                  onChange={chooseMode}
                />
              ) : null}
            </>
          )}
          <Field
            label={say('Adresse (facultatif)', 'العنوان (اختياري)', 'Address (optional)')}
            value={address}
            onChangeText={setAddress}
          />
        </Card>
      </Section>
      <Section title={say('Produits', 'المنتجات', 'Products')}>
        <Card>
          {!itemsOpen ? (
            <Text style={text.muted}>
              {say(
                'Commande expédiée : les produits ne changent plus.',
                'الطلب مشحون: لم تعد المنتجات قابلة للتغيير.',
                'Order shipped: the products can no longer change.',
              )}
            </Text>
          ) : null}
          {lines.map((line) => {
            const o = offer(line.offerId);
            const choices = o ? formats(o) : [];
            return (
              <View key={line.offerId} style={[styles.line, line.removed && styles.removed]}>
                <View style={styles.row}>
                  <Thumb uri={o?.imageUrl ?? null} size={48} />
                  <View style={styles.grow}>
                    <Text style={styles.lineTitle} numberOfLines={2}>
                      {o?.title ?? title(line)}
                    </Text>
                    {o && (o.variantLabel || line.packSize > 1) ? (
                      <Text style={text.muted}>
                        {withPack(o.variantLabel ?? '', line.packSize, locale).replace(/^ — /, '')}
                      </Text>
                    ) : null}
                  </View>
                  {line.added ? (
                    <Text style={styles.added}>{say('Ajouté', 'أُضيف', 'Added')}</Text>
                  ) : null}
                  {line.removed ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => change(line.offerId, { removed: false })}
                    >
                      <Text style={styles.removedTag}>
                        {say('Retiré ↺', 'أُزيل ↺', 'Removed ↺')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {!line.removed && itemsOpen ? (
                  <>
                    {o && choices.length > 1 ? (
                      <View style={styles.wrap}>
                        {choices.map((size) => (
                          <Chip
                            key={size}
                            label={
                              size === 1
                                ? say('À l’unité', 'بالقطعة', 'Single')
                                : withPack('', size, locale).trim()
                            }
                            on={line.packSize === size}
                            onPress={() =>
                              change(line.offerId, {
                                packSize: size,
                                price: dinarsText(unitPrice(o, size)),
                              })
                            }
                          />
                        ))}
                      </View>
                    ) : null}
                    <View style={styles.row}>
                      <View style={styles.grow}>
                        <Field
                          label={say('Prix (DA)', 'السعر (دج)', 'Price (DA)')}
                          value={line.price}
                          onChangeText={(price) => change(line.offerId, { price })}
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <Stepper label="−" onPress={() => step(line, -1)} />
                      <Text style={[text.heading, styles.qty]}>{line.quantity}</Text>
                      <Stepper label="+" onPress={() => step(line, 1)} />
                    </View>
                    {o && o.stock < line.quantity * line.packSize ? (
                      <Text style={text.muted}>
                        {say(`Stock : ${o.stock}`, `المخزون: ${o.stock}`, `Stock: ${o.stock}`)}
                      </Text>
                    ) : null}
                  </>
                ) : !line.removed ? (
                  <Text style={text.muted}>
                    {line.price} DA × {line.quantity}
                  </Text>
                ) : null}
              </View>
            );
          })}
          {itemsOpen ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setPicking(true)}
                style={({ pressed }) => [styles.addProduct, pressed && styles.addProductPressed]}
              >
                <Text style={styles.addProductText}>
                  {say('+ Ajouter un produit', '+ إضافة منتج', '+ Add a product')}
                </Text>
              </Pressable>
              <ShopProductPicker
                open={picking}
                offers={offers}
                onClose={() => setPicking(false)}
                onAdd={addOffer}
              />
            </>
          ) : null}
        </Card>
      </Section>
      {itemsOpen ? (
        <Section title={say('Remise et livraison', 'الخصم والتوصيل', 'Discount and delivery')}>
          <Card>
            <Segmented<'AMOUNT' | 'PERCENT'>
              options={[
                ['AMOUNT', say('Remise en DA', 'خصم بالدينار', 'Discount in DA')],
                ['PERCENT', say('Remise en %', 'خصم بالنسبة', 'Discount in %')],
              ]}
              value={discountKind}
              onChange={setDiscountKind}
            />
            <Field
              label={
                discountKind === 'AMOUNT'
                  ? say('Remise (DA)', 'الخصم (دج)', 'Discount (DA)')
                  : say('Remise (%)', 'الخصم (%)', 'Discount (%)')
              }
              value={discountText}
              onChangeText={setDiscountText}
              keyboardType="decimal-pad"
            />
            <Field
              label={say('Livraison (DA)', 'التوصيل (دج)', 'Delivery (DA)')}
              value={feeText}
              onChangeText={setFeeText}
              keyboardType="decimal-pad"
            />
          </Card>
        </Section>
      ) : null}
      {editing ? (
        <Section
          title={say(
            'Raison (montrée au client)',
            'السبب (يظهر للزبون)',
            'Reason (shown to the client)',
          )}
        >
          <Card>
            <View style={styles.wrap}>
              {EDIT_REASONS.map((r) => (
                <Chip
                  key={r}
                  label={reasonLabel[r]}
                  on={reason === r}
                  onPress={() => setReason(r)}
                />
              ))}
            </View>
          </Card>
        </Section>
      ) : (
        <Field
          label={say(
            'Note interne (facultatif)',
            'ملاحظة داخلية (اختياري)',
            'Internal note (optional)',
          )}
          value={note}
          onChangeText={setNote}
          maxLength={500}
          multiline
        />
      )}
      <Section title={say('Total', 'المجموع', 'Total')}>
        <Card>
          {stock.map((s) => (
            <Text key={s.offerId} style={text.muted}>
              {title({ offerId: s.offerId, packSize: 1 })} :{' '}
              {s.pieces > 0
                ? say(
                    `+${s.pieces} au stock`,
                    `+${s.pieces} إلى المخزون`,
                    `+${s.pieces} back to stock`,
                  )
                : say(`${s.pieces} du stock`, `${s.pieces} من المخزون`, `${s.pieces} from stock`)}
            </Text>
          ))}
          {totals.discountMinor > 0 ? (
            <Text style={text.muted}>
              {say('Remise', 'الخصم', 'Discount')} : −{formatMoney(totals.discountMinor, locale)}
            </Text>
          ) : null}
          <Text style={text.heading}>
            {order && order.totalMinor !== totals.totalMinor ? (
              <Text style={styles.old}>{formatMoney(order.totalMinor, locale)} → </Text>
            ) : null}
            {say('À encaisser', 'المبلغ المحصّل', 'To collect')} :{' '}
            {formatMoney(totals.totalMinor, locale)}
          </Text>
          {failure ? <Notice tone="error">{failureText(failure)}</Notice> : null}
          <Button
            label={editing ? say('Enregistrer', 'حفظ', 'Save') : say('Créer', 'إنشاء', 'Create')}
            variant="strong"
            busy={busy}
            disabled={problem !== null}
            saved={editing && !changed}
            why={problem}
            onPress={() => void submit()}
          />
        </Card>
      </Section>
    </>
  );
}

function Chip({
  label,
  on,
  onPress,
}: {
  readonly label: string;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[text.body, on && styles.chipOnText]}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ label, onPress }: { readonly label: string; readonly onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.stepper}
    >
      <Text style={text.heading}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: { gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  lineTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  addProduct: {
    minHeight: 48,
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addProductPressed: { backgroundColor: '#dfe6ff' },
  addProductText: { color: colors.primaryDark, fontWeight: '800', fontSize: 15 },
  removed: { opacity: 0.55 },
  added: { color: colors.success, fontWeight: '700', fontSize: 12 },
  removedTag: { color: colors.danger, fontWeight: '700', fontSize: 12 },
  qty: { minWidth: 24, textAlign: 'center' },
  stepper: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipOnText: { color: colors.card },
  old: { textDecorationLine: 'line-through', color: colors.muted, fontWeight: '400' },
});
