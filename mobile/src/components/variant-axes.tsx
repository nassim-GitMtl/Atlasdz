import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { text } from '@/components/ui';
import { fill } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import { pickVariant, swatchColor, valueState, type VariantSplit } from '@/lib/variant-axes';

/**
 * Colour swatches then a size row (owner, 2026-12-23, mockup fe55a94c), as on the website.
 * Sold-out choices are crossed but stay selectable (to see sellers or ask for an alert); a pair
 * the shop never made is disabled.
 */
export function VariantAxes({
  split,
  selected,
  onSelect,
  available,
  detail,
}: {
  readonly split: VariantSplit;
  readonly selected: string;
  readonly onSelect: (id: string) => void;
  readonly available: (id: string) => boolean;
  /** A small line under a size (the seller's stock left), from the option it would pick. */
  readonly detail?: (id: string) => string | undefined;
}) {
  const { t } = useI18n();
  const chosen = split.valuesOf(selected);
  return (
    <View style={styles.axes}>
      {split.axes.map((axis, index) => (
        <View key={axis.kind} style={styles.axis}>
          <Text style={text.heading}>
            {chosen[index]
              ? fill(t.variants.chosen, { kind: t.variants[axis.kind], label: chosen[index] })
              : t.variants[axis.kind]}
          </Text>
          <View
            style={axis.kind === 'color' ? styles.swatches : styles.options}
            accessibilityRole="radiogroup"
          >
            {axis.values.map((value) => {
              const state = valueState(split, selected, index, value, available);
              const target = pickVariant(split, selected, index, value, available);
              const isChosen = chosen[index] === value;
              const label = state === 'ok' ? value : fill(t.variants.soldOut, { label: value });
              if (axis.kind === 'color') {
                const swatch = swatchColor(value);
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isChosen, disabled: target === undefined }}
                    accessibilityLabel={label}
                    disabled={target === undefined}
                    onPress={() => target && onSelect(target)}
                    style={styles.swatch}
                  >
                    <View style={[styles.ring, isChosen && styles.ringChosen]}>
                      <View
                        style={[
                          styles.dot,
                          swatch ? { backgroundColor: swatch } : styles.dotNone,
                          state !== 'ok' && styles.faded,
                        ]}
                      >
                        {state !== 'ok' ? <View style={styles.slash} /> : null}
                      </View>
                    </View>
                    <Text
                      numberOfLines={2}
                      style={[styles.swatchText, isChosen && styles.swatchTextChosen]}
                    >
                      {value}
                    </Text>
                  </Pressable>
                );
              }
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isChosen, disabled: target === undefined }}
                  accessibilityLabel={label}
                  disabled={target === undefined}
                  onPress={() => target && onSelect(target)}
                  style={[
                    styles.option,
                    isChosen && styles.optionChosen,
                    state === 'out' && styles.optionOut,
                    state === 'missing' && styles.missing,
                  ]}
                >
                  {state === 'out' ? <View style={styles.slashBox} /> : null}
                  <Text
                    style={[
                      styles.optionText,
                      isChosen && styles.optionTextChosen,
                      state !== 'ok' && styles.mutedText,
                    ]}
                  >
                    {value}
                  </Text>
                  {detail && target ? <Text style={styles.detail}>{detail(target)}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  axes: { gap: 14 },
  axis: { gap: 8 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 64, alignItems: 'center', gap: 4, minHeight: 44 },
  ring: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringChosen: { borderColor: colors.primary },
  dot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.18)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotNone: { backgroundColor: colors.surface },
  faded: { opacity: 0.45 },
  slash: {
    position: 'absolute',
    width: 56,
    height: 1.5,
    backgroundColor: '#5b6779',
    transform: [{ rotate: '-45deg' }],
  },
  swatchText: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  swatchTextChosen: { color: colors.ink, fontWeight: '700' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    minWidth: 56,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  optionChosen: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.soft },
  optionOut: { backgroundColor: '#f7f8fb', borderColor: colors.line },
  missing: { opacity: 0.45 },
  slashBox: {
    position: 'absolute',
    width: 90,
    height: 1,
    backgroundColor: '#9aa3b2',
    transform: [{ rotate: '-35deg' }],
  },
  optionText: { fontSize: 15, color: colors.ink, fontWeight: '600' },
  optionTextChosen: { color: colors.primaryDark, fontWeight: '700' },
  mutedText: { color: colors.muted },
  detail: { fontSize: 11, color: colors.muted, fontWeight: '600' },
});
