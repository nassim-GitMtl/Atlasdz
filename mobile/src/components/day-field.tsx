import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Popup } from '@/components/popup';
import { Text } from '@/components/text';
import { addDays, addMonths, dayCounts, monthCells } from '@/lib/calendar';
import { dayText, monthText } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { algiersDay } from '@/lib/promotion';
import { colors } from '@/lib/theme';

/** Cells side by side, seven to a line. */
function Weeks<T>({
  cells,
  children,
}: {
  readonly cells: readonly T[];
  readonly children: (cell: T) => ReactNode;
}) {
  const rows = Array.from({ length: Math.ceil(cells.length / 7) }, (_, row) => row);
  return (
    <View>
      {rows.map((row) => (
        <View key={row} style={styles.week}>
          {Array.from({ length: 7 }, (_, column) => {
            const at = row * 7 + column;
            return (
              <View key={column} style={styles.slot}>
                {at < cells.length ? children(cells[at] as T) : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Cell({
  label,
  name,
  selected,
  today = false,
  disabled = false,
  onPress,
}: {
  readonly label: string;
  /** What a screen reader says: the full date, or « 3 days ». */
  readonly name: string;
  readonly selected: boolean;
  readonly today?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cell,
        today && styles.today,
        pressed && styles.pressed,
        selected && styles.selected,
      ]}
    >
      <Text style={[styles.cellText, disabled && styles.off, selected && styles.selectedText]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Looks like a field, opens a popup instead of the keyboard. */
function PickButton({
  label,
  shown,
  icon,
  error,
  hint,
  onPress,
}: {
  readonly label: string;
  readonly shown: string | null;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly error: boolean;
  readonly hint?: string | undefined;
  readonly onPress: () => void;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown ?? t.checkout.choose}`}
        onPress={onPress}
        style={({ pressed }) => [styles.input, error && styles.error, pressed && styles.pressed]}
      >
        <Text style={[styles.value, !shown && styles.empty]} numberOfLines={1}>
          {shown ?? t.checkout.choose}
        </Text>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </Pressable>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** A date, chosen on a calendar and never typed (owner, 2026-12-24). Values are « yyyy-mm-dd ». */
export function DayField({
  label,
  value,
  onChange,
  min,
  max,
  error = false,
  hint,
}: {
  readonly label: string;
  /** Empty: no day chosen yet. */
  readonly value: string;
  readonly onChange: (day: string) => void;
  readonly min?: string;
  readonly max?: string;
  readonly error?: boolean;
  readonly hint?: string;
}) {
  const { locale, rtl } = useI18n();
  const today = algiersDay(new Date().toISOString());
  const start = (value || min || today).slice(0, 7);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(start);
  const before = !min || addMonths(month, -1) >= min.slice(0, 7);
  const after = !max || addMonths(month, 1) <= max.slice(0, 7);
  const arrow = (step: -1 | 1, on: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        step < 0
          ? say(locale, ['Mois précédent', 'الشهر السابق', 'Previous month'])
          : say(locale, ['Mois suivant', 'الشهر التالي', 'Next month'])
      }
      accessibilityState={{ disabled: !on }}
      disabled={!on}
      onPress={() => setMonth(addMonths(month, step))}
      style={[styles.arrow, !on && styles.arrowOff]}
    >
      <Ionicons
        name={step < 0 === rtl ? 'chevron-forward' : 'chevron-back'}
        size={22}
        color={colors.ink}
      />
    </Pressable>
  );
  return (
    <>
      <PickButton
        label={label}
        shown={value ? dayText(value, locale) : null}
        icon="calendar-outline"
        error={error}
        hint={hint}
        onPress={() => {
          setMonth(start);
          setOpen(true);
        }}
      />
      <Popup visible={open} title={label} onClose={() => setOpen(false)}>
        <View style={styles.month}>
          {arrow(-1, before)}
          <Text style={styles.monthText} accessibilityLiveRegion="polite">
            {monthText(month, locale)}
          </Text>
          {arrow(1, after)}
        </View>
        <View>
          {/* 6 December 2026 is a Sunday: the names of a week. */}
          <Weeks cells={Array.from({ length: 7 }, (_, n) => addDays('2026-12-06', n))}>
            {(day) => <Text style={styles.weekday}>{dayText(day, locale, 'weekday')}</Text>}
          </Weeks>
          <Weeks cells={monthCells(month)}>
            {(day) =>
              day ? (
                <Cell
                  label={String(Number(day.slice(8)))}
                  name={dayText(day, locale)}
                  selected={day === value}
                  today={day === today}
                  disabled={(min !== undefined && day < min) || (max !== undefined && day > max)}
                  onPress={() => {
                    onChange(day);
                    setOpen(false);
                  }}
                />
              ) : null
            }
          </Weeks>
        </View>
      </Popup>
    </>
  );
}

/** A number of days, tapped in a grid and never typed (owner, 2026-12-24). */
export function DaysField({
  label,
  value,
  onChange,
  min,
  max,
  error = false,
  optional = false,
}: {
  readonly label: string;
  /** Digits, as the forms keep it; empty when nothing is chosen. */
  readonly value: string;
  readonly onChange: (days: string) => void;
  readonly min: number;
  readonly max: number;
  readonly error?: boolean;
  /** Offers « Ne pas préciser », which empties the field. */
  readonly optional?: boolean;
}) {
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const current = /^\d+$/.test(value.trim()) ? Number(value.trim()) : undefined;
  const count = (n: number) =>
    n === 0
      ? say(locale, ['Le jour même', 'في نفس اليوم', 'Same day'])
      : say(locale, [
          n === 1 ? '1 jour' : `${n} jours`,
          n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`,
          n === 1 ? '1 day' : `${n} days`,
        ]);
  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <>
      <PickButton
        label={label}
        shown={current === undefined ? null : count(current)}
        icon="chevron-down"
        error={error}
        onPress={() => setOpen(true)}
      />
      <Popup visible={open} title={label} onClose={() => setOpen(false)}>
        <Weeks cells={dayCounts(min, max, current)}>
          {(n) => (
            <Cell
              label={String(n)}
              name={count(n)}
              selected={n === current}
              onPress={() => choose(String(n))}
            />
          )}
        </Weeks>
        {optional ? (
          <Pressable accessibilityRole="button" onPress={() => choose('')} style={styles.clear}>
            <Text style={styles.clearText}>
              {say(locale, ['Ne pas préciser', 'بدون تحديد', 'Leave it out'])}
            </Text>
          </Pressable>
        ) : null}
      </Popup>
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  input: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  value: { flex: 1, fontSize: 16, color: colors.ink },
  empty: { color: colors.muted },
  error: { borderColor: colors.danger, borderWidth: 2 },
  hint: { fontSize: 13, color: colors.muted },
  month: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  monthText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '800',
    color: colors.ink,
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  arrowOff: { opacity: 0.3 },
  week: { flexDirection: 'row' },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 1 },
  weekday: { paddingVertical: 6, fontSize: 12, color: colors.muted },
  cell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.ink },
  today: { borderWidth: 1, borderColor: colors.primary },
  pressed: { backgroundColor: colors.soft },
  selected: { backgroundColor: colors.primary },
  selectedText: { color: '#fff', fontWeight: '800' },
  off: { color: colors.muted, opacity: 0.45 },
  clear: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontSize: 15, fontWeight: '700', color: colors.primary },
});
