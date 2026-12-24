import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { localized } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Locale } from '@/lib/types';

type Category = {
  readonly slug: string;
  readonly title: { fr: string; ar: string; en?: string | undefined };
  readonly productCount: number;
};
const ICONS: readonly [RegExp, keyof typeof Ionicons.glyphMap][] = [
  [/bijou|montre|jewel|watch/, 'diamond-outline'],
  [/sac|chaussure|bag|shoe/, 'bag-handle-outline'],
  [/^mode/, 'shirt-outline'],
  [/maison|home|meuble|deco/, 'home-outline'],
  [/cuisine|kitchen|alimentation|food|epicerie/, 'restaurant-outline'],
  [/electron|telephon|phone|informatique|tech/, 'phone-portrait-outline'],
  [/beaute|beauty|soin|cosmet|parfum/, 'sparkles-outline'],
  [/enfant|jouet|bebe|kid|toy|baby/, 'happy-outline'],
  [/librair|livre|book|papeter/, 'book-outline'],
  [/artisan|craft|art/, 'color-palette-outline'],
  [/mode|vetement|fashion|cloth|chaussure/, 'shirt-outline'],
  [/sport|fitness/, 'barbell-outline'],
  [/auto|moto|voiture|car/, 'car-outline'],
  [/sante|health|pharma/, 'medkit-outline'],
];
/** Pastel squares, each icon at least 4.5:1 on its own. */
const TINTS = [
  { background: '#f3e8ff', ink: '#7e3bb5' },
  { background: '#dcf5ee', ink: '#0b6b57' },
  { background: '#ffefd6', ink: '#8a4b00' },
  { background: '#e3ebff', ink: '#1e40c8' },
  { background: '#ffe4e6', ink: '#b3122c' },
  { background: '#e3f2fa', ink: '#13698f' },
] as const;
const iconFor = (slug: string) =>
  ICONS.find(([test]) => test.test(slug))?.[1] ?? 'pricetag-outline';
const say = (locale: Locale, fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

/**
 * The categories bar (approved 2026-12-10): « Toutes les catégories » opens every category with
 * its icon and number of products; beside it, chips for the busiest ones, the current marked.
 */
export function CategoryBar({
  categories,
  current,
  onChange,
  locale,
  dark = false,
  tiles = false,
  extras = [],
}: {
  readonly categories: readonly Category[];
  readonly current: string | null;
  readonly onChange: (slug: string | null) => void;
  readonly locale: Locale;
  /** On the navy header (redesign 2026-12-12): see-through chips with white text. */
  readonly dark?: boolean;
  /** The home's coloured squares with the name below (owner, 2026-12-23). */
  readonly tiles?: boolean;
  /** Tiles before the categories: « Promos » and « Importation » (owner, 2026-12-23). */
  readonly extras?: readonly {
    readonly icon: keyof typeof Ionicons.glyphMap;
    readonly label: string;
    readonly background: string;
    readonly ink: string;
    readonly active?: boolean;
    readonly onPress: () => void;
  }[];
}) {
  const [open, setOpen] = useState(false);
  const busiest = [...categories]
    .filter((c) => c.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, 10);
  const all = [...categories].sort((a, b) =>
    localized(a.title, locale).localeCompare(localized(b.title, locale), locale),
  );
  const allLabel = say(locale, 'Toutes les catégories', 'كل الفئات', 'All categories');
  const pick = (slug: string | null) => {
    onChange(slug);
    setOpen(false);
  };
  const row = tiles ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tiles}
    >
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.tile}>
        <View style={[styles.square, { backgroundColor: colors.navy }]}>
          <Ionicons name="grid-outline" size={24} color="#fff" />
        </View>
        <Text style={styles.tileName} numberOfLines={1}>
          {say(locale, 'Toutes', 'الكل', 'All')}
        </Text>
      </Pressable>
      {extras.map((extra) => (
        <Pressable
          key={extra.label}
          accessibilityRole="button"
          accessibilityLabel={extra.label}
          accessibilityState={{ selected: extra.active === true }}
          onPress={extra.onPress}
          style={styles.tile}
        >
          <View
            style={[
              styles.square,
              { backgroundColor: extra.background },
              extra.active && styles.squareOn,
            ]}
          >
            <Ionicons name={extra.icon} size={24} color={extra.ink} />
          </View>
          <Text style={[styles.tileName, extra.active && styles.tileNameOn]} numberOfLines={1}>
            {extra.label}
          </Text>
        </Pressable>
      ))}
      {busiest.map((category, at) => {
        const active = current === category.slug;
        const tint = TINTS[at % TINTS.length] ?? TINTS[0];
        return (
          <Pressable
            key={category.slug}
            accessibilityRole="button"
            accessibilityLabel={localized(category.title, locale)}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(active ? null : category.slug)}
            style={styles.tile}
          >
            <View
              style={[
                styles.square,
                { backgroundColor: tint.background },
                active && styles.squareOn,
              ]}
            >
              <Ionicons name={iconFor(category.slug)} size={24} color={tint.ink} />
            </View>
            <Text style={[styles.tileName, active && styles.tileNameOn]} numberOfLines={2}>
              {localized(category.title, locale)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  ) : null;
  return (
    <View style={tiles ? undefined : styles.bar}>
      {row}
      {tiles ? null : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allLabel}
            onPress={() => setOpen(true)}
            style={styles.menuButton}
          >
            <Ionicons name="menu" size={20} color="#fff" />
          </Pressable>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {busiest.map((category) => {
              const active = current === category.slug;
              return (
                <Pressable
                  key={category.slug}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => onChange(active ? null : category.slug)}
                  style={[
                    styles.chip,
                    active && styles.chipOn,
                    dark && styles.chipDark,
                    dark && active && styles.chipDarkOn,
                  ]}
                >
                  <Ionicons
                    name={iconFor(category.slug)}
                    size={16}
                    color={dark ? '#fff' : active ? colors.primaryDark : colors.ink}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      active && styles.chipTextOn,
                      dark && styles.chipTextDark,
                    ]}
                    numberOfLines={1}
                  >
                    {localized(category.title, locale)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{allLabel}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={say(locale, 'Fermer', 'إغلاق', 'Close')}
              onPress={() => setOpen(false)}
              style={styles.close}
            >
              <Ionicons name="close" size={24} color={colors.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.list}>
            <Pressable
              accessibilityRole="button"
              onPress={() => pick(null)}
              style={[styles.row, current === null && styles.rowOn]}
            >
              <View style={styles.icon}>
                <Ionicons name="grid-outline" size={22} color={colors.primary} />
              </View>
              <Text style={styles.rowName}>
                {say(locale, 'Tout le catalogue', 'كل الكتالوج', 'The whole catalogue')}
              </Text>
            </Pressable>
            {all.map((category) => (
              <Pressable
                key={category.slug}
                accessibilityRole="button"
                accessibilityState={{ selected: current === category.slug }}
                onPress={() => pick(category.slug)}
                style={[styles.row, current === category.slug && styles.rowOn]}
              >
                <View style={styles.icon}>
                  <Ionicons name={iconFor(category.slug)} size={22} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowName}>{localized(category.title, locale)}</Text>
                  <Text style={styles.rowCount}>
                    {category.productCount === 1
                      ? say(locale, '1 produit', 'منتج واحد', '1 product')
                      : `${category.productCount} ${say(locale, 'produits', 'منتجات', 'products')}`}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tiles: { gap: 4, paddingHorizontal: 8 },
  tile: { width: 78, alignItems: 'center', gap: 6 },
  square: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareOn: { borderWidth: 2.5, borderColor: colors.navy },
  tileName: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
  },
  tileNameOn: { fontWeight: '800', color: colors.navy },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { gap: 8, paddingEnd: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.soft },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  chipTextOn: { color: colors.primaryDark },
  chipDark: { backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.32)' },
  chipDarkOn: { backgroundColor: 'rgba(255,255,255,0.22)', borderColor: '#fff' },
  chipTextDark: { color: '#fff' },
  sheet: { flex: 1, backgroundColor: colors.card },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  rowOn: { backgroundColor: colors.soft },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  rowCount: { fontSize: 13, color: colors.muted },
});
