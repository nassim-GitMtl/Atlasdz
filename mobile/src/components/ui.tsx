import { Fennou } from '@/components/fennou';
import type { FennouVariant } from '@/lib/fennou';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  I18nManager,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusedField, useKeyboardRoom } from '@/components/keyboard-room';
import { Text, TextInput } from '@/components/text';

import { useI18n } from '@/lib/i18n';
import { scrollToField } from '@/lib/keyboard-space';
import { loaderLift } from '@/lib/loader-position';
import { errorMessage } from '@/lib/strings';
import { colors, gap } from '@/lib/theme';

/**
 * Scrollable page with pull-to-refresh when `onRefresh` is given. The page, its footer and the
 * field being typed in stay above the keyboard (owner, 2026-12-24).
 */
export function Screen({
  children,
  refreshing = false,
  onRefresh,
  direction,
  footer,
  chat = false,
}: {
  readonly children: ReactNode;
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
  readonly direction?: 'ltr' | 'rtl';
  /** Fixed under the scrolling page (e.g. a SaveBar); the page leaves room for it. */
  readonly footer?: ReactNode;
  /** A conversation: opens on the last message and stays on it. */
  readonly chat?: boolean;
}) {
  const { box, room } = useKeyboardRoom();
  const focusedField = useFocusedField();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  // iOS does it itself on a page without a footer, popups included.
  const native = Platform.OS === 'ios' && !footer;
  const space = native ? 0 : room;
  useEffect(() => {
    if (space === 0) return;
    // Once the page has its new height.
    const timer = setTimeout(() => {
      if (chat) return scroll.current?.scrollToEnd({ animated: true });
      box.current?.measureInWindow((_x, y, _width, height) =>
        focusedField((field) => {
          const to = scrollToField(field, { top: y, bottom: y + height - space }, offset.current);
          if (to !== null) scroll.current?.scrollTo({ y: to, animated: true });
        }),
      );
    }, 60);
    return () => clearTimeout(timer);
  }, [space, chat, box, focusedField]);
  return (
    <View
      ref={box}
      collapsable={false}
      style={[styles.screen, direction && { direction }, { paddingBottom: space }]}
    >
      <ScrollView
        ref={scroll}
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          footer ? (chat ? styles.contentChat : styles.contentWithFooter) : null,
          direction && { direction },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={native}
        scrollEventThrottle={32}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
        }}
        onContentSizeChange={
          chat ? () => scroll.current?.scrollToEnd({ animated: false }) : undefined
        }
        refreshControl={
          onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined
        }
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

/**
 * Navy block saying what the screen is for (seller space redesign, 2026-12-22). Under a native
 * navy header that already shows the title, pass only `subtitle`.
 */
export function ScreenHeader({
  title,
  subtitle,
  children,
}: {
  readonly title?: string;
  readonly subtitle?: string | null | undefined;
  /** The screen's main action (e.g. « + Nouvelle commande »), under the text. */
  readonly children?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      {title ? (
        <Text accessibilityRole="header" style={styles.headerTitle}>
          {title}
        </Text>
      ) : null}
      {subtitle ? (
        <Text style={[styles.headerSubtitle, !title && styles.headerSubtitleAlone]}>
          {subtitle}
        </Text>
      ) : null}
      {children ? <View style={styles.headerAction}>{children}</View> : null}
    </View>
  );
}

/** A titled group of blocks. */
export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** White bar fixed at the bottom of a form, for its main button(s). Pass it as Screen `footer`. */
export function SaveBar({ children }: { readonly children: ReactNode }) {
  // Above the home indicator on recent iPhones (no tab bar under stack screens).
  const { bottom } = useSafeAreaInsets();
  return <View style={[styles.saveBar, { paddingBottom: Math.max(12, bottom) }]}>{children}</View>;
}

/** Two-column grid of Tiles. */
export function TileGrid({ children }: { readonly children: ReactNode }) {
  return <View style={styles.tileGrid}>{children}</View>;
}

/** A square-ish shortcut: icon, label, optional « to do » line or counter. */
export function Tile({
  icon,
  label,
  todo,
  badge,
  onPress,
}: {
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly label: string;
  readonly todo?: string | null | undefined;
  readonly badge?: number;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, todo, badge ? String(badge) : null].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={styles.tileTop}>
        <View style={styles.tileIcon}>
          <Ionicons name={icon} size={22} color={colors.primary} />
        </View>
        {badge ? (
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
      {todo ? <Text style={styles.tileTodo}>{todo}</Text> : null}
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  why,
  saved = false,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: 'primary' | 'secondary' | 'danger' | 'strong';
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** Shown under a greyed-out button: what is missing (owner, 2026-12-12: no silent buttons). */
  readonly why?: string | null | undefined;
  /** A save button with nothing new to save (owner, 2026-12-21): grey « ✓ Enregistré ». */
  readonly saved?: boolean;
}) {
  const { t } = useI18n();
  const done = saved && !busy;
  const inactive = disabled || busy || done;
  const shown = done ? `✓ ${t.common.savedButton}` : label;
  const button = (
    <Pressable
      accessibilityRole="button"
      // Keeps its name while the spinner replaces the text (busy is announced by the state).
      accessibilityLabel={shown}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'danger' && styles.dangerButton,
        variant === 'strong' && styles.strongButton,
        inactive && styles.inactive,
        done && styles.savedButton,
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator
          aria-hidden
          color={
            variant === 'secondary'
              ? colors.olive
              : variant === 'strong'
                ? colors.amberInk
                : colors.card
          }
        />
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'secondary' && styles.secondaryText,
            variant === 'strong' && styles.strongText,
            done && styles.savedText,
          ]}
        >
          {shown}
        </Text>
      )}
    </Pressable>
  );
  if (!disabled || busy || !why) return button;
  return (
    <View style={styles.withWhy}>
      {button}
      <Text style={styles.why}>{why}</Text>
    </View>
  );
}

export function Field({
  label,
  hint,
  error,
  style,
  ...input
}: TextInputProps & {
  readonly label: string;
  readonly hint?: string;
  readonly error?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={colors.muted}
        {...input}
        // Merged, not replaced: a screen's style adds to the field's border and background.
        style={[
          styles.input,
          input.multiline && styles.multiline,
          error && styles.inputError,
          style,
        ]}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Notice({
  children,
  tone = 'info',
}: {
  readonly children: ReactNode;
  readonly tone?: 'info' | 'error' | 'success';
}) {
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[
        styles.notice,
        tone === 'error' && styles.noticeError,
        tone === 'success' && styles.noticeSuccess,
      ]}
    >
      <Ionicons
        aria-hidden
        name={
          tone === 'error'
            ? 'alert-circle'
            : tone === 'success'
              ? 'checkmark-circle'
              : 'information-circle'
        }
        size={20}
        color={
          tone === 'error' ? colors.danger : tone === 'success' ? colors.success : colors.primary
        }
      />
      <Text style={styles.noticeText}>{children}</Text>
    </View>
  );
}

/** Loading, error (with retry) or nothing. */
export function LoadState({
  loading,
  error,
  onRetry,
}: {
  readonly loading: boolean;
  readonly error?: string;
  readonly onRetry: () => void;
}) {
  const { t } = useI18n();
  if (error) {
    return (
      <View style={styles.center}>
        <Fennou variant={error === 'NETWORK' ? 'offline' : 'something-went-wrong'} size={128} />
        <Notice tone="error">{errorMessage(t, error)}</Notice>
        <Button label={t.common.retry} variant="secondary" onPress={onRetry} />
      </View>
    );
  }
  if (loading) return <Loading label={t.common.loading} />;
  return null;
}

const LOADER = 80;

/** Fennou while a screen loads, in the middle of the phone screen (owner, 2026-12-23). */
function Loading({ label }: { readonly label: string }) {
  const { height } = useWindowDimensions();
  const box = useRef<ComponentRef<typeof View>>(null);
  const [lift, setLift] = useState<number | null>(null);
  const place = useCallback(() => {
    box.current?.measureInWindow((_x, y) => setLift(loaderLift(height, y, LOADER)));
  }, [height]);
  return (
    <View
      ref={box}
      onLayout={place}
      style={[styles.center, lift === null ? null : { paddingTop: lift }]}
    >
      {/* Only after 300 ms, so quick screens never flash him. */}
      <View accessibilityRole="progressbar" accessibilityLabel={label}>
        <Fennou variant="page-loading" size={LOADER} delayMs={300} />
      </View>
    </View>
  );
}

/** Nothing to show yet: icon in a soft circle, a title, a line and one clear action. */
export function Empty({
  icon,
  fennou,
  title,
  text,
  action,
}: {
  readonly icon?: keyof typeof Ionicons.glyphMap;
  /** Fennou in place of the icon, on the customer's empty screens. */
  readonly fennou?: FennouVariant;
  readonly title?: string;
  readonly text?: string;
  /** A ready button ({ label, onPress }) or any element, as before. */
  readonly action?: ReactNode | { readonly label: string; readonly onPress: () => void };
}) {
  const button =
    action && typeof action === 'object' && 'label' in action && 'onPress' in action ? (
      <Button label={action.label} onPress={action.onPress} />
    ) : (
      (action as ReactNode)
    );
  return (
    <View style={styles.center}>
      {fennou ? (
        <Fennou variant={fennou} size={140} />
      ) : icon ? (
        <View style={styles.emptyIcon}>
          <Ionicons name={icon} size={32} color={colors.primary} />
        </View>
      ) : null}
      {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
      {button}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  readonly label: string;
  readonly tone?: 'neutral' | 'good' | 'bad' | 'wait';
}) {
  return (
    <View
      style={[
        styles.badge,
        tone === 'good' && { backgroundColor: colors.successSoft },
        tone === 'bad' && { backgroundColor: colors.dangerSoft },
        tone === 'wait' && { backgroundColor: colors.warningSoft },
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          tone === 'good' && { color: colors.success },
          tone === 'bad' && { color: colors.danger },
          tone === 'wait' && { color: colors.warning },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function Checkbox({
  checked,
  label,
  onToggle,
}: {
  readonly checked: boolean;
  readonly label: string;
  readonly onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={checked}
      onPress={onToggle}
      style={styles.checkRow}
    >
      <Ionicons
        name={checked ? 'checkbox' : 'square-outline'}
        size={26}
        color={checked ? colors.olive : colors.muted}
      />
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

/** Search field with a magnifier and a clear button (seller lists). */
export function SearchBar({
  label,
  value,
  onChangeText,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.search}>
      <Ionicons name="search" size={20} color={colors.muted} />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.muted}
        style={styles.searchInput}
        value={value}
        onChangeText={onChangeText}
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="×"
          hitSlop={10}
          onPress={() => onChangeText('')}
        >
          <Ionicons name="close-circle" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A label with an on/off switch (« Même prix partout », promotion…); the whole row toggles. */
export function SwitchRow({
  value,
  label,
  detail,
  onToggle,
}: {
  readonly value: boolean;
  readonly label: string;
  readonly detail?: string | null;
  readonly onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      aria-checked={value}
      accessibilityLabel={label}
      onPress={onToggle}
      style={styles.switchRow}
    >
      <View style={styles.rowBody}>
        <Text style={styles.switchLabel}>{label}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch
          value={value}
          trackColor={{ false: '#c6ccda', true: colors.primary }}
          thumbColor={colors.card}
          // Web: white knob when on too (react-native-web's own prop).
          {...({ activeThumbColor: colors.card } as object)}
          ios_backgroundColor="#c6ccda"
        />
      </View>
    </Pressable>
  );
}

export function Card({ children }: { readonly children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

/** A menu row: icon, label, optional detail or badge, and a direction-aware arrow. */
export function ListRow({
  icon,
  label,
  detail,
  badge,
  onPress,
}: {
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly label: string;
  readonly detail?: string;
  readonly badge?: number;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label} (${badge})` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.soft }]}
    >
      <Ionicons name={icon} size={22} color={colors.olive} />
      <View style={styles.rowBody}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
      <Ionicons
        name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'}
        size={18}
        color={colors.muted}
      />
    </Pressable>
  );
}

/** Two to four mutually exclusive choices shown side by side. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  readonly options: readonly (readonly [T, string])[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {options.map(([option, label]) => (
        <Pressable
          key={option}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === option }}
          onPress={() => onChange(option)}
          style={[styles.segment, value === option && styles.segmentActive]}
        >
          <Text
            style={[styles.segmentText, value === option && styles.segmentTextActive]}
            numberOfLines={2}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export const text = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '800', color: colors.ink },
  heading: { fontSize: 18, fontWeight: '800', color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
  price: { fontSize: 20, fontWeight: '800', color: colors.primary },
  link: { fontSize: 15, fontWeight: '700', color: colors.olive },
});

const styles = StyleSheet.create({
  withWhy: { gap: 6 },
  why: { fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  screen: { flex: 1, backgroundColor: colors.page },
  content: { padding: gap, gap, paddingBottom: 40 },
  contentChat: { paddingBottom: gap },
  /** Room for the SaveBar (50 px button + 2 × 12 padding) so it never hides the last field. */
  contentWithFooter: { paddingBottom: 40 + 74 },
  header: {
    backgroundColor: colors.navy,
    borderRadius: 14,
    paddingHorizontal: gap,
    paddingVertical: 18,
    gap: 4,
  },
  headerTitle: { fontSize: 24, fontWeight: '800', color: colors.card },
  headerSubtitle: { fontSize: 14, lineHeight: 20, color: '#c9d3ee' },
  headerAction: { marginTop: 10 },
  headerSubtitleAlone: { fontSize: 15, lineHeight: 22, color: colors.card },
  section: { gap: 10 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted },
  saveBar: {
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: gap,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 8,
  },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 96,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 6,
  },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  tileLabel: { fontSize: 15, fontWeight: '700', color: colors.ink },
  tileTodo: { fontSize: 13, fontWeight: '600', color: colors.warning },
  button: {
    minHeight: 50,
    borderRadius: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.olive },
  secondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  dangerButton: { backgroundColor: colors.danger },
  strongButton: { backgroundColor: colors.amber },
  strongText: { color: colors.amberInk },
  inactive: { opacity: 0.5 },
  savedButton: { backgroundColor: colors.line, borderColor: colors.line, opacity: 1 },
  savedText: { color: colors.muted },
  pressed: { opacity: 0.8 },
  buttonText: { color: colors.card, fontSize: 16, fontWeight: '800' },
  secondaryText: { color: colors.ink },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.ink,
  },
  multiline: { minHeight: 110, textAlignVertical: 'top', paddingTop: 12, paddingBottom: 12 },
  inputError: { borderColor: colors.danger, borderWidth: 2 },
  hint: { fontSize: 13, color: colors.muted },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 14,
    padding: 14,
    backgroundColor: colors.soft,
  },
  noticeError: { backgroundColor: colors.dangerSoft },
  noticeSuccess: { backgroundColor: colors.successSoft },
  noticeText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.ink },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  emptyText: { fontSize: 16, color: colors.muted, textAlign: 'center' },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.soft,
  },
  badgeText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  searchInput: { flex: 1, minHeight: 48, fontSize: 16, color: colors.ink },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  switchLabel: { fontSize: 16, fontWeight: '700', color: colors.ink },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  checkLabel: { flex: 1, fontSize: 15, color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingVertical: 8,
  },
  rowBody: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  rowDetail: { fontSize: 13, color: colors.muted },
  countBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.coral,
  },
  countText: { color: colors.card, fontSize: 12, fontWeight: '800' },
  segments: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  segmentTextActive: { color: colors.card },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    padding: gap,
    gap: 12,
  },
});
