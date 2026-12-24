import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlacePicker, type Place } from '@/components/place-picker';
import { Text } from '@/components/text';
import { Button, LoadState } from '@/components/ui';
import { api } from '@/lib/api';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useLibrary } from '@/lib/library';
import { readJson, writeJson } from '@/lib/local-store';
import { say } from '@/lib/notification-copy';
import { useOpeningOver } from '@/lib/opening';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { claimPopup } from '@/lib/visit-popup';
import type { DeliveryDestination } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** Times the sheet opened by itself (at most twice: « Plus tard » once). */
const ASKED = 'atlas.communeAsked';
/** Once per app launch. */
let shownThisLaunch = false;

/** The register's communes grouped by wilaya, sorted for the pickers. */
export function usePlaces() {
  const { locale } = useI18n();
  const destinations = useRequest('destinations', () =>
    api<{ items: DeliveryDestination[] }>('/api/v1/delivery/destinations'),
  );
  const items = useMemo(
    () => (destinations.data?.items ?? []).filter((d) => d.wilaya),
    [destinations.data],
  );
  const wilayas = useMemo(() => {
    const byId = new Map<string, Place & { code: string }>();
    for (const d of items)
      if (d.wilaya)
        byId.set(d.wilaya.id, {
          id: d.wilaya.id,
          code: d.wilaya.code,
          label: `${d.wilaya.code} — ${localized(d.wilaya.name, locale)}`,
        });
    return [...byId.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [items, locale]);
  return { destinations, items, wilayas };
}

/** The register writes French names in capitals: « SOUR » reads « Sour ». */
export const pretty = (name: string) =>
  name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(
          /(^|[\s'’-])(\p{L})/gu,
          (_, sep: string, letter: string) => sep + letter.toUpperCase(),
        )
    : name;

/**
 * The commune kept on the phone or the account: its id, « Sour » and « Sour, Mostaganem »
 * (names null while unknown or none chosen).
 */
export function useHomeCommune() {
  const { locale } = useI18n();
  const library = useLibrary();
  const { items } = usePlaces();
  const id = library.delivery?.destinationId ?? null;
  const place = items.find((d) => d.id === id);
  const short = place ? pretty(localized(place.name, locale)) : null;
  const wilaya = place?.wilaya ? pretty(localized(place.wilaya.name, locale)) : null;
  // « Mostaganem », not « Mostaganem, Mostaganem ».
  const full = short && wilaya && wilaya !== short ? `${short}, ${wilaya}` : short;
  return { id, short, full };
}

/**
 * The commune asked once at first opening (owner, 2026-12-19) when neither the phone nor the
 * account has one; `forced` opens it from « Livrer à ». Saved on the phone and the account.
 */
export function CommuneSheet({
  forced = false,
  asks = true,
  onPick,
  onClose,
}: {
  readonly forced?: boolean;
  /** Also asks by itself at the first opening (the home and the product page). */
  readonly asks?: boolean;
  readonly onPick?: (wilaya: Place | null, commune: Place) => void;
  readonly onClose?: () => void;
}) {
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const library = useLibrary();
  // Never asked to a shop looking at its own pages (owner, 2026-12-24).
  const seller = useSession().actor === 'seller';
  const [auto, setAuto] = useState(false);
  // null = not touched yet: the pickers show the commune already chosen (owner, 2026-12-19).
  const [picked, setPicked] = useState<{ wilaya: Place | null; commune: Place | null } | null>(
    null,
  );
  const { destinations, items, wilayas } = usePlaces();
  const current = useMemo(() => {
    const place = items.find((d) => d.id === library.delivery?.destinationId);
    if (!place?.wilaya) return { wilaya: null, commune: null };
    const wilayaId = place.wilaya.id;
    return {
      wilaya: wilayas.find((w) => w.id === wilayaId) ?? null,
      commune: { id: place.id, label: localized(place.name, locale) },
    };
  }, [items, wilayas, library.delivery?.destinationId, locale]);
  const wilaya = picked ? picked.wilaya : current.wilaya;
  const commune = picked ? picked.commune : current.commune;
  const setWilaya = (next: Place | null) => setPicked({ wilaya: next, commune: null });
  const setCommune = (next: Place | null) => setPicked({ wilaya, commune: next });

  const needed = library.deliveryKnown && library.delivery === null;
  // Never over Fennou's opening: the question comes once it has faded into the app.
  const opened = useOpeningOver();
  useEffect(() => {
    if (!asks || !needed || !opened || shownThisLaunch) return;
    shownThisLaunch = true;
    void readJson<number>(ASKED, 0).then((asked) => {
      if (asked >= 2 || !claimPopup()) return;
      void writeJson(ASKED, asked + 1);
      setAuto(true);
    });
  }, [asks, needed, opened]);

  const communes = useMemo(
    () =>
      items
        .filter((d) => d.wilaya?.id === wilaya?.id)
        .map((d) => ({ id: d.id, label: localized(d.name, locale) }))
        .sort((a, b) => a.label.localeCompare(b.label, locale)),
    [items, wilaya, locale],
  );
  const close = () => {
    setAuto(false);
    setPicked(null);
    onClose?.();
  };
  const save = () => {
    if (!commune) return;
    library.rememberDelivery({
      destinationId: commune.id,
      wilayaId: wilaya?.id ?? null,
      mode: library.delivery?.mode ?? 'HOME',
    });
    void writeJson(ASKED, 2);
    onPick?.(wilaya, commune);
    close();
  };

  return (
    <Modal
      visible={forced || (auto && !seller)}
      transparent
      animationType="slide"
      onRequestClose={close}
    >
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="close">
        <Pressable
          style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]}
          onPress={() => undefined}
          accessibilityViewIsModal
        >
          <View style={styles.titleRow}>
            <Ionicons name="location" size={22} color={colors.primary} />
            <Text style={styles.title} accessibilityRole="header">
              {say(locale, [
                'Où livrer vos commandes ?',
                'أين نوصل طلباتك؟',
                'Where should we deliver?',
              ])}
            </Text>
          </View>
          <Text style={styles.hint}>
            {say(locale, [
              'Vos prix de livraison, les boutiques et les offres près de chez vous.',
              'أسعار التوصيل، والمتاجر والعروض القريبة منك.',
              'Your delivery prices, and the shops and offers near you.',
            ])}
          </Text>
          <LoadState
            loading={destinations.loading && !destinations.data}
            error={destinations.data ? undefined : destinations.error}
            onRetry={() => void destinations.reload()}
          />
          {destinations.data ? (
            <>
              <PlacePicker
                label={say(locale, ['Wilaya', 'الولاية', 'Wilaya'])}
                value={wilaya}
                places={wilayas}
                onChange={setWilaya}
              />
              <PlacePicker
                label={say(locale, ['Commune', 'البلدية', 'Commune'])}
                value={commune}
                places={communes}
                disabled={wilaya === null}
                onChange={setCommune}
              />
            </>
          ) : null}
          <Button
            label={say(locale, ['Enregistrer', 'حفظ', 'Save'])}
            disabled={!commune}
            onPress={save}
          />
          <Pressable accessibilityRole="button" onPress={close} style={styles.later}>
            <Text style={styles.laterText}>
              {forced
                ? say(locale, ['Fermer', 'إغلاق', 'Close'])
                : say(locale, ['Plus tard', 'لاحقًا', 'Later'])}
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    gap: 12,
    padding: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: colors.card,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.ink },
  hint: { color: colors.muted },
  later: { alignItems: 'center', paddingVertical: 10 },
  laterText: { color: colors.muted, fontWeight: '700' },
});
