import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button, Field, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';

type Single = 'color' | 'size' | 'style';
const ORDER: readonly Single[] = ['color', 'size', 'style'];
/** Between the two values of a combined option ("Rouge · M"), as the API stores it. */
const SEPARATOR = ' · ';
const MAX_OPTIONS = 30;

const PRESETS: Record<Single, readonly { label: string; dot?: string }[]> = {
  color: [
    { label: 'Noir', dot: '#111111' },
    { label: 'Blanc', dot: '#ffffff' },
    { label: 'Gris', dot: '#8a8f99' },
    { label: 'Beige', dot: '#d9c7a7' },
    { label: 'Marron', dot: '#7a4b2a' },
    { label: 'Rouge', dot: '#d02c2c' },
    { label: 'Rose', dot: '#ec7fb1' },
    { label: 'Orange', dot: '#f08a24' },
    { label: 'Jaune', dot: '#f2c94c' },
    { label: 'Vert', dot: '#2e9e5b' },
    { label: 'Bleu', dot: '#2f6fe0' },
    { label: 'Violet', dot: '#7b4fd1' },
  ],
  size: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '36', '38', '40', '42', '44'].map((label) => ({
    label,
  })),
  style: [],
};

export interface Options {
  readonly kind: string;
  readonly labels: readonly string[];
}

/** Stored kind + labels → one or two kinds with their values. */
export function readOptions(options: Options) {
  const parts = options.kind
    .split('_')
    .filter((part): part is Single => (ORDER as readonly string[]).includes(part));
  if (parts.length === 2) {
    const first = new Set<string>();
    const second = new Set<string>();
    for (const label of options.labels) {
      const [a, b] = label.split(SEPARATOR);
      if (a) first.add(a);
      if (b) second.add(b);
    }
    return [
      { kind: parts[0] as Single, values: [...first] },
      { kind: parts[1] as Single, values: [...second] },
    ];
  }
  return parts.length === 1 ? [{ kind: parts[0] as Single, values: [...options.labels] }] : [];
}

/** One or two kinds with values → stored kind + every combination. */
export function writeOptions(groups: readonly { kind: Single; values: readonly string[] }[]) {
  const used = [...groups]
    .filter((group) => group.values.length > 0)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const [first, second] = used;
  if (!first) return { kind: '', labels: [] as string[] };
  if (!second) return { kind: first.kind, labels: [...first.values] };
  return {
    kind: `${first.kind}_${second.kind}`,
    labels: first.values.flatMap((a) => second.values.map((b) => `${a}${SEPARATOR}${b}`)),
  };
}

/** Whether the options can be sent: none, or 2 to 30. */
export const optionsProblem = (options: Options) =>
  options.kind !== '' && (options.labels.length < 2 || options.labels.length > MAX_OPTIONS);

/**
 * Options in a few taps (owner, 2026-12-11): ready-made chips or the seller's own values, for
 * one kind or two at once (colour and size…); two kinds make every combination.
 */
export function VariantPicker({
  value,
  onChange,
}: {
  readonly value: Options;
  readonly onChange: (next: Options) => void;
}) {
  const { t, locale } = useI18n();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const [groups, setGroups] = useState(() => readOptions(value));
  const [custom, setCustom] = useState<Record<number, string>>({});
  const update = (next: { kind: Single; values: string[] }[]) => {
    setGroups(next);
    onChange(writeOptions(next));
  };
  const toggle = (index: number, label: string) =>
    update(
      groups.map((group, i) =>
        i !== index
          ? group
          : {
              ...group,
              values: group.values.includes(label)
                ? group.values.filter((v) => v !== label)
                : [...group.values, label],
            },
      ),
    );
  const addCustom = (index: number) => {
    const label = (custom[index] ?? '').trim().replace(/[,·]/g, ' ').slice(0, 18);
    const group = groups[index];
    if (label && group && !group.values.some((v) => v.toLowerCase() === label.toLowerCase()))
      update(groups.map((g, i) => (i === index ? { ...g, values: [...g.values, label] } : g)));
    setCustom((now) => ({ ...now, [index]: '' }));
  };
  const combos = writeOptions(groups).labels;
  const free = ORDER.filter((kind) => !groups.some((group) => group.kind === kind));
  return (
    <View style={styles.wrap}>
      {groups.length < 2 ? (
        <View style={styles.chips}>
          {(groups.length === 0 ? ORDER : free).map((kind) => (
            <Chip
              key={kind}
              label={`+ ${t.variants[kind]}`}
              on={false}
              onPress={() => update([...groups, { kind, values: [] }])}
            />
          ))}
        </View>
      ) : null}
      {groups.map((group, index) => (
        <View key={group.kind} style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={text.heading}>{t.variants[group.kind]}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => update(groups.filter((_, i) => i !== index))}
            >
              <Text style={text.link}>{words('Retirer', 'إزالة', 'Remove')}</Text>
            </Pressable>
          </View>
          <View style={styles.chips}>
            {[
              ...PRESETS[group.kind].map((preset) => preset.label),
              ...group.values.filter((v) => !PRESETS[group.kind].some((p) => p.label === v)),
            ].map((label) => (
              <Chip
                key={label}
                label={label}
                dot={PRESETS[group.kind].find((preset) => preset.label === label)?.dot}
                on={group.values.includes(label)}
                onPress={() => toggle(index, label)}
              />
            ))}
          </View>
          <Field
            label={words('Autre valeur', 'قيمة أخرى', 'Other value')}
            value={custom[index] ?? ''}
            onChangeText={(next) => setCustom((now) => ({ ...now, [index]: next }))}
            onSubmitEditing={() => addCustom(index)}
            maxLength={18}
          />
          <Button
            label={words('Ajouter', 'إضافة', 'Add')}
            variant="secondary"
            onPress={() => addCustom(index)}
          />
        </View>
      ))}
      {combos.length > 0 ? (
        <Text style={combos.length < 2 || combos.length > MAX_OPTIONS ? styles.bad : text.muted}>
          {combos.length < 2
            ? words(
                'Choisissez au moins 2 options (ou retirez ce type).',
                'اختر خيارين على الأقل (أو أزل هذا النوع).',
                'Choose at least 2 options (or remove this kind).',
              )
            : combos.length > MAX_OPTIONS
              ? words(
                  `${combos.length} options : ${MAX_OPTIONS} au plus.`,
                  `${combos.length} خيارًا: ${MAX_OPTIONS} كحد أقصى.`,
                  `${combos.length} options: ${MAX_OPTIONS} at most.`,
                )
              : `${combos.length} options : ${combos.join(', ')}`}
        </Text>
      ) : null}
    </View>
  );
}

function Chip({
  label,
  on,
  dot,
  onPress,
}: {
  readonly label: string;
  readonly on: boolean;
  readonly dot?: string | undefined;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>
        {label}
        {on ? ' ✓' : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  group: { gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12 },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.soft },
  chipText: { fontSize: 14, color: colors.ink },
  chipTextOn: { color: colors.primary, fontWeight: '700' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: colors.line },
  bad: { fontSize: 14, color: colors.danger, fontWeight: '600' },
});
