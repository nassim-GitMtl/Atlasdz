import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { fill, formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { colors } from '@/lib/theme';

/**
 * "Verified seller" chip, shown only when staff recorded the register and NIF check
 * (`verifiedAt`). `detailed` adds what was checked, when, and what it does not guarantee.
 */
export function VerifiedBadge({
  verifiedAt,
  detailed = false,
}: {
  readonly verifiedAt: string | null | undefined;
  readonly detailed?: boolean;
}) {
  const { t, locale } = useI18n();
  if (!verifiedAt) return null;
  const meaning = fill(t.store.verifiedMeaning, { date: formatDate(verifiedAt, locale) });
  return (
    <View style={styles.wrap}>
      <View
        style={styles.chip}
        accessible
        accessibilityLabel={detailed ? t.store.verified : `${t.store.verified}. ${meaning}`}
      >
        <Ionicons name="checkmark-circle" size={15} color={colors.primaryDark} />
        <Text style={styles.label}>{t.store.verified}</Text>
      </View>
      {detailed ? <Text style={styles.meaning}>{meaning}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, alignItems: 'flex-start' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.soft,
  },
  label: { color: colors.primaryDark, fontSize: 12, fontWeight: '600' },
  meaning: { color: colors.muted, fontSize: 13, lineHeight: 18 },
});
