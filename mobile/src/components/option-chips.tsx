import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { fill } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';

/**
 * One choice among a product's options (sizes, colours, styles), as 44 pt chips. Options with
 * nothing in stock are crossed out but stay selectable (to see sellers or ask for an alert).
 */
export function OptionChips({
  variants,
  selected,
  onSelect,
  available = () => true,
}: {
  readonly variants: readonly { readonly id: string; readonly label: string }[];
  readonly selected: string | null;
  readonly onSelect: (id: string) => void;
  readonly available?: (id: string) => boolean;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.options} accessibilityRole="radiogroup">
      {variants.map((variant) => {
        const chosen = variant.id === selected;
        const inStock = available(variant.id);
        return (
          <Pressable
            key={variant.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: chosen }}
            accessibilityLabel={
              inStock ? variant.label : fill(t.variants.soldOut, { label: variant.label })
            }
            onPress={() => onSelect(variant.id)}
            style={[styles.option, chosen && styles.optionSelected]}
          >
            <Text style={[styles.text, chosen && styles.textSelected, !inStock && styles.out]}>
              {variant.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  option: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.soft },
  text: { fontSize: 15, color: colors.ink },
  textSelected: { fontWeight: '700' },
  out: { color: colors.muted, textDecorationLine: 'line-through' },
});
