import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardRoom } from '@/components/keyboard-room';
import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { Button, text } from '@/components/ui';
import { VariantAxes } from '@/components/variant-axes';
import { imageUri } from '@/lib/config';
import { formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import {
  filterProducts,
  groupProducts,
  type ProductGroup,
  type ShopOrderOffer,
} from '@/lib/shop-order';
import { colors } from '@/lib/theme';
import { splitVariants } from '@/lib/variant-axes';

/**
 * « Ajouter un produit » (owner, 2026-12-23, mockup 34a505eb): one line per product with its
 * photo, options and stock, a search and aisle chips; a product opens a sheet to pick the colour
 * and size, single or pack, and the quantity.
 */
export function ShopProductPicker({
  open,
  offers,
  onClose,
  onAdd,
}: {
  readonly open: boolean;
  readonly offers: readonly ShopOrderOffer[];
  readonly onClose: () => void;
  readonly onAdd: (offerId: string, packSize: number, quantity: number) => void;
}) {
  const { locale } = useI18n();
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const groups = useMemo(() => groupProducts(offers), [offers]);
  const aisles = useMemo(() => {
    const seen = new Map<string, string>();
    for (const group of groups)
      if (group.category) seen.set(group.category.slug, group.category.title);
    return [...seen];
  }, [groups]);
  const [query, setQuery] = useState('');
  const [aisle, setAisle] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ProductGroup | null>(null);
  const shown = filterProducts(groups, query, aisle);
  const stockLine = (stock: number) =>
    stock === 0
      ? say('Épuisé', 'نفد', 'Sold out')
      : say(`${stock} en stock`, `${stock} في المخزون`, `${stock} in stock`);

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <KeyboardRoom style={styles.screen}>
        <View style={styles.bar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={say('Fermer', 'إغلاق', 'Close')}
            onPress={onClose}
            style={styles.barButton}
          >
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          <Text style={styles.barTitle}>
            {say('Ajouter un produit', 'إضافة منتج', 'Add a product')}
          </Text>
        </View>
        <FlatList
          data={shown}
          keyExtractor={(group) => group.productId}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View style={styles.head}>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={say('Rechercher un produit', 'ابحث عن منتج', 'Search a product')}
                placeholderTextColor={colors.muted}
                accessibilityLabel={say(
                  'Rechercher un produit',
                  'ابحث عن منتج',
                  'Search a product',
                )}
                style={styles.search}
              />
              {aisles.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chips}>
                    {[[null, say('Tous', 'الكل', 'All')] as const, ...aisles].map(
                      ([slug, name]) => (
                        <Pressable
                          key={slug ?? 'all'}
                          accessibilityRole="button"
                          accessibilityState={{ selected: aisle === slug }}
                          onPress={() => setAisle(slug)}
                          style={[styles.chip, aisle === slug && styles.chipOn]}
                        >
                          <Text style={[styles.chipText, aisle === slug && styles.chipTextOn]}>
                            {name}
                          </Text>
                        </Pressable>
                      ),
                    )}
                  </View>
                </ScrollView>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <Text style={[text.muted, styles.empty]}>
              {say('Aucun produit trouvé.', 'لا يوجد منتج.', 'No product found.')}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => setChosen(item)}
              style={({ pressed }) => [
                styles.product,
                item.stock === 0 && styles.dim,
                pressed && styles.pressed,
              ]}
            >
              <Thumb uri={item.imageUrl} size={56} />
              <View style={styles.grow}>
                <Text style={styles.name} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={text.muted}>
                  {formatMoney(item.fromMinor, locale)}
                  {item.options > 1
                    ? say(
                        ` · ${item.options} options`,
                        ` · ${item.options} خيارات`,
                        ` · ${item.options} options`,
                      )
                    : ''}
                </Text>
                <Text
                  style={[
                    styles.stock,
                    item.stock === 0 ? styles.out : item.stock <= 5 ? styles.low : null,
                  ]}
                >
                  {stockLine(item.stock)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.primary} />
            </Pressable>
          )}
        />
        {chosen ? (
          <OptionSheet
            group={chosen}
            onClose={() => setChosen(null)}
            onAdd={(offerId, packSize, quantity) => {
              onAdd(offerId, packSize, quantity);
              setChosen(null);
              onClose();
            }}
          />
        ) : null}
      </KeyboardRoom>
    </Modal>
  );
}

export function Thumb({ uri, size }: { readonly uri: string | null; readonly size: number }) {
  const box = { width: size, height: size, borderRadius: 10 };
  return uri ? (
    <Photo uri={imageUri(uri, 'small')} style={[styles.thumb, box]} />
  ) : (
    <View style={[styles.thumb, styles.thumbEmpty, box]}>
      <Ionicons name="cube-outline" size={size / 2.4} color={colors.muted} />
    </View>
  );
}

/** The chosen product: colour and size, single or pack, quantity, then « Ajouter ». */
function OptionSheet({
  group,
  onClose,
  onAdd,
}: {
  readonly group: ProductGroup;
  readonly onClose: () => void;
  readonly onAdd: (offerId: string, packSize: number, quantity: number) => void;
}) {
  const { locale } = useI18n();
  const say = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const split = splitVariants(
    group.variantKind,
    group.offers.map((offer) => ({ id: offer.id, label: offer.variantLabel ?? '' })),
  );
  const first = group.offers.find((offer) => offer.stock > 0) ?? group.offers[0];
  const [offerId, setOfferId] = useState(first?.id ?? '');
  const offer = group.offers.find((o) => o.id === offerId) ?? first;
  const formats = offer
    ? [...(offer.sellsUnit ? [{ size: 1, priceMinor: offer.priceMinor }] : []), ...offer.packs]
    : [];
  const [packSize, setPackSize] = useState(formats[0]?.size ?? 1);
  const format = formats.find((f) => f.size === packSize) ?? formats[0];
  const [quantity, setQuantity] = useState(1);
  if (!offer || !format) return null;
  const pieces = format.size * quantity;
  const enough = offer.stock >= pieces;
  const pick = (id: string) => {
    setOfferId(id);
    setQuantity(1);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={styles.veil}
        onPress={onClose}
        accessibilityLabel={say('Fermer', 'إغلاق', 'Close')}
      />
      <View style={styles.sheet}>
        <View style={styles.grab} />
        <ScrollView contentContainerStyle={styles.sheetBody}>
          <View style={styles.top}>
            <Thumb uri={group.imageUrl} size={64} />
            <View style={styles.grow}>
              <Text style={styles.name}>{group.title}</Text>
              <Text style={text.muted}>{formatMoney(offer.priceMinor, locale)}</Text>
            </View>
          </View>
          {split ? (
            <VariantAxes
              split={split}
              selected={offer.id}
              onSelect={pick}
              available={(id) => (group.offers.find((o) => o.id === id)?.stock ?? 0) > 0}
              detail={(id) => {
                const stock = group.offers.find((o) => o.id === id)?.stock ?? 0;
                return stock === 0 ? say('épuisé', 'نفد', 'sold out') : String(stock);
              }}
            />
          ) : group.offers.length > 1 ? (
            <View style={styles.chips}>
              {group.offers.map((o) => (
                <Pressable
                  key={o.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: o.id === offer.id }}
                  onPress={() => pick(o.id)}
                  style={[styles.option, o.id === offer.id && styles.optionOn]}
                >
                  <Text style={styles.optionText}>{o.variantLabel ?? '—'}</Text>
                  <Text style={styles.small}>{o.stock}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text
            style={[
              styles.stock,
              offer.stock === 0 ? styles.out : offer.stock <= 5 ? styles.low : null,
            ]}
          >
            {offer.stock === 0
              ? say('Épuisé', 'نفد', 'Sold out')
              : say(
                  `${offer.stock} en stock`,
                  `${offer.stock} في المخزون`,
                  `${offer.stock} in stock`,
                )}
          </Text>
          {formats.length > 1 ? (
            <View style={styles.chips}>
              {formats.map((f) => (
                <Pressable
                  key={f.size}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: f.size === format.size }}
                  onPress={() => setPackSize(f.size)}
                  style={[styles.option, f.size === format.size && styles.optionOn]}
                >
                  <Text style={styles.optionText}>
                    {f.size === 1
                      ? say('À l’unité', 'بالقطعة', 'Single')
                      : say(`Pack de ${f.size}`, `حزمة من ${f.size}`, `Pack of ${f.size}`)}
                    {' · '}
                    {formatMoney(f.priceMinor, locale)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.qtyRow}>
            <Text style={text.heading}>{say('Quantité', 'الكمية', 'Quantity')}</Text>
            <View style={styles.qty}>
              <Round label="−" onPress={() => setQuantity(Math.max(1, quantity - 1))} />
              <Text style={[text.heading, styles.qtyValue]}>{quantity}</Text>
              <Round label="+" onPress={() => setQuantity(Math.min(99, quantity + 1))} />
            </View>
          </View>
          <Button
            variant="strong"
            label={
              enough
                ? say(
                    `Ajouter à la commande · ${formatMoney(format.priceMinor * quantity, locale)}`,
                    `أضف إلى الطلب · ${formatMoney(format.priceMinor * quantity, locale)}`,
                    `Add to the order · ${formatMoney(format.priceMinor * quantity, locale)}`,
                  )
                : say('Pas assez de stock', 'المخزون غير كافٍ', 'Not enough stock')
            }
            disabled={!enough}
            onPress={() => onAdd(offer.id, format.size, quantity)}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

function Round({ label, onPress }: { readonly label: string; readonly onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.round}
    >
      <Text style={styles.roundText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 48,
    paddingBottom: 10,
    paddingHorizontal: 8,
    backgroundColor: colors.navy,
  },
  barButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  barTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  list: { padding: 12, gap: 10, paddingBottom: 40 },
  head: { gap: 10, marginBottom: 2 },
  search: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: colors.card,
    fontSize: 16,
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  chipTextOn: { color: '#fff' },
  empty: { textAlign: 'center', paddingVertical: 24 },
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  pressed: { backgroundColor: colors.soft },
  dim: { opacity: 0.55 },
  grow: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  stock: { fontSize: 13, fontWeight: '600', color: colors.success },
  low: { color: colors.warning },
  out: { color: colors.danger },
  thumb: { backgroundColor: colors.surface },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  veil: { flex: 1, backgroundColor: 'rgba(14,23,48,0.45)' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
  },
  grab: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
  },
  sheetBody: { padding: 16, gap: 14, paddingBottom: 36 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  option: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  optionOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.soft },
  optionText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  small: { fontSize: 11, color: colors.muted },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  qty: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyValue: { minWidth: 24, textAlign: 'center' },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundText: { fontSize: 22, fontWeight: '800', color: colors.primary },
});
