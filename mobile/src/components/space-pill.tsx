import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Notice } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { afterSignIn } from '@/lib/navigation';
import { type AppSpace, useSession } from '@/lib/session';
import { say } from '@/lib/notification-copy';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const ICON: Record<AppSpace, IconName> = {
  customer: 'bag-handle-outline',
  seller_user: 'storefront-outline',
  staff: 'shield-checkmark-outline',
};

/**
 * The current space as a pill in every screen's top bar (owner, 2026-12-19): tap it, pick
 * Boutique, Ma boutique or Administration. Hidden for accounts with only one space.
 */
export function SpacePill({ tone = 'dark' }: { readonly tone?: 'dark' | 'light' }) {
  const { t, locale } = useI18n();
  const session = useSession();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<AppSpace | null>(null);
  const [failure, setFailure] = useState<ReturnType<typeof errorCode> | null>(null);
  if (session.status !== 'signedIn') return null;
  if (session.spaces !== null && session.spaces.length < 2) return null;
  const current: AppSpace =
    session.actor === 'seller' ? 'seller_user' : session.actor === 'admin' ? 'staff' : 'customer';
  const label = (space: AppSpace) =>
    space === 'seller_user'
      ? t.login.spaceSeller
      : space === 'staff'
        ? t.login.spaceAdmin
        : t.login.spaceShop;
  // Older sign-ins do not know the account's spaces: offer all, the API refuses the others.
  const known = session.spaces ?? ['customer', 'seller_user', 'staff'];
  const spaces = (['customer', 'seller_user', 'staff'] as const).filter(
    (space) => space === 'customer' || known.includes(space),
  );
  const ink = tone === 'dark' ? '#fff' : colors.ink;
  // Short words in the pill (approved 2026-12-19); the sheet keeps the full names.
  const short = (space: AppSpace) =>
    space === 'seller_user'
      ? say(locale, ['Vendeur', 'البائع', 'Seller'])
      : space === 'staff'
        ? say(locale, ['Admin', 'الإدارة', 'Admin'])
        : say(locale, ['Boutique', 'المتجر', 'Shop']);

  async function go(space: AppSpace) {
    if (space === current) return setOpen(false);
    setBusy(space);
    setFailure(null);
    try {
      const result = await session.switchSpace(space);
      setOpen(false);
      // The shop and the team may ask for the 6-digit code: the « Changer d'espace » screen.
      if (result === 'code') return router.push('/space');
      afterSignIn(space === 'seller_user' ? 'seller' : space === 'staff' ? 'admin' : 'customer');
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.login.switchTitle}: ${label(current)}`}
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={[
          styles.pill,
          tone === 'dark'
            ? { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.28)' }
            : { backgroundColor: colors.surface, borderColor: colors.line },
        ]}
      >
        <Ionicons name={ICON[current]} size={16} color={ink} />
        <Text style={[styles.pillText, { color: ink }]} numberOfLines={1}>
          {short(current)}
        </Text>
        <Ionicons name="chevron-down" size={14} color={ink} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
            onPress={() => undefined}
            accessibilityViewIsModal
          >
            <Text style={styles.title} accessibilityRole="header">
              {t.login.switchTitle}
            </Text>
            {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
            {spaces.map((space) => (
              <Pressable
                key={space}
                accessibilityRole="button"
                accessibilityState={{ selected: space === current, busy: busy === space }}
                disabled={busy !== null}
                onPress={() => void go(space)}
                style={[styles.row, space === current && styles.rowCurrent]}
              >
                <View style={styles.icon}>
                  <Ionicons name={ICON[space]} size={20} color={colors.primary} />
                </View>
                <Text style={styles.rowText}>{label(space)}</Text>
                {space === current ? (
                  <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                ) : busy === space ? (
                  <Text style={styles.busy}>…</Text>
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                )}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 170,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    gap: 8,
    padding: 18,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: colors.card,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowCurrent: { borderColor: colors.primary, backgroundColor: colors.surface },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  rowText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.ink },
  busy: { color: colors.muted, fontSize: 18 },
});

/** The top bar's right side: the space pill, then the client's bell when given. */
export function HeaderActions({
  tone = 'dark',
  bell,
}: {
  readonly tone?: 'dark' | 'light';
  readonly bell?: React.ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginEnd: 8 }}>
      <SpacePill tone={tone} />
      {bell}
    </View>
  );
}
