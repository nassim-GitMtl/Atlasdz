import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { I18nManager, Pressable, StyleSheet, View } from 'react-native';

import { CourierSection } from '@/components/courier-section';
import type { Place } from '@/components/place-picker';
import { Text, TextInput } from '@/components/text';
import {
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
  Section,
  Segmented,
  SwitchRow,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { dinarsText, parseDinars } from '@/lib/collections';
import { sharedPrices, wilayaSaves, type PriceEdit } from '@/lib/delivery-setup';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { DeliveryDestination, SellerDeliveryRate } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

type Modes = 'BOTH' | 'HOME' | 'DESK';
type FreeShipping = {
  enabled: boolean;
  minSubtotalMinor: number;
  modes: Modes;
  wilayaIds: string[];
};
type WilayaRow = { id: string; code: string; label: string };

/**
 * « Livraison » (approved mockup « Livraison simple », 2026-12-22): the courier, the prices
 * (one price everywhere or one line per wilaya), free shipping, and one « Enregistrer ».
 */
export default function DeliveryScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const destinations = useRequest('destinations', () =>
    session.request<{ items: DeliveryDestination[] }>('/api/v1/delivery/destinations'),
  );
  const rates = useRequest('seller-rates', () =>
    session.request<{ items: SellerDeliveryRate[] }>('/api/v1/seller/delivery'),
  );
  const free = useRequest('free-shipping', () =>
    session.request<FreeShipping>('/api/v1/seller/delivery/free-shipping'),
  );
  const [savedNote, setSavedNote] = useState(false);
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);

  // Back from a wilaya's screen: its changes show here (not on the first visit).
  const visited = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (visited.current) void rates.reload();
      visited.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const items = useMemo(() => destinations.data?.items ?? [], [destinations.data]);
  const wilayas = useMemo(() => {
    const byId = new Map<string, WilayaRow>();
    for (const d of items) {
      if (d.wilaya)
        byId.set(d.wilaya.id, {
          id: d.wilaya.id,
          code: d.wilaya.code,
          label: `${d.wilaya.code} — ${localized(d.wilaya.name, locale)}`,
        });
    }
    return [...byId.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [items, locale]);
  const departures: Place[] = wilayas.map((w) => ({ id: w.code, label: w.label }));
  // Test places: communes without a wilaya (wilaya entries themselves are not places).
  const hasTest = items.some((d) => !d.wilaya && d.kind !== 'WILAYA');
  const ready = destinations.data && rates.data && free.data;

  return (
    <DeliveryBody
      key={
        ready
          ? `${rates.data?.items.map((r) => r.version).join(',')}|${JSON.stringify(free.data)}`
          : 'loading'
      }
      loading={!ready}
      header={
        <>
          <ScreenHeader
            subtitle={words(
              'Ce que vos clients paient et qui livre',
              'ما يدفعه زبائنك ومن يوصّل',
              'What your customers pay and who delivers',
            )}
          />
          <CourierSection wilayas={departures} />
          <LoadState
            loading={!ready && !destinations.error && !rates.error && !free.error}
            error={destinations.error ?? rates.error ?? free.error}
            onRetry={() => {
              void destinations.reload();
              void rates.reload();
              void free.reload();
            }}
          />
        </>
      }
      rates={rates.data?.items ?? []}
      free={free.data}
      wilayas={wilayas}
      hasTest={hasTest}
      savedNote={savedNote}
      onSaved={async () => {
        await Promise.all([rates.reload(), free.reload()]);
        setSavedNote(true);
      }}
      onEdit={() => setSavedNote(false)}
    />
  );
}

function DeliveryBody({
  loading,
  header,
  rates,
  free,
  wilayas,
  hasTest,
  savedNote,
  onSaved,
  onEdit,
}: {
  readonly loading: boolean;
  readonly header: React.ReactNode;
  readonly rates: readonly SellerDeliveryRate[];
  readonly free: FreeShipping | undefined;
  readonly wilayas: readonly WilayaRow[];
  readonly hasTest: boolean;
  readonly savedNote: boolean;
  readonly onSaved: () => Promise<void>;
  readonly onEdit: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const shared = sharedPrices(rates);
  const sharedHome = shared ? dinarsText(shared.shippingFeeMinor) : '';
  const sharedDesk =
    shared?.stopDeskFeeMinor !== undefined ? dinarsText(shared.stopDeskFeeMinor) : '';
  const [same, setSame] = useState(shared !== undefined);
  const [home, setHome] = useState(sharedHome);
  const [desk, setDesk] = useState(sharedDesk);
  const [edits, setEdits] = useState<Record<string, PriceEdit>>({});
  const [freeOn, setFreeOn] = useState(free?.enabled ?? false);
  const [amount, setAmount] = useState(
    free && free.minSubtotalMinor > 0 ? dinarsText(free.minSubtotalMinor) : '',
  );
  const [modes, setModes] = useState<Modes>(free?.modes ?? 'BOTH');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const rateOf = (id: string) => rates.find((r) => r.destination.id === id);
  const homeMinor = parseDinars(home);
  const deskMinor = desk.trim() === '' ? null : parseDinars(desk);
  const sameValid = homeMinor !== null && (desk.trim() === '' || deskMinor !== null);
  const sameDirty = same && (!shared || home !== sharedHome || desk !== sharedDesk);
  const saves = same ? [] : wilayaSaves(rates, edits);
  const minimum = amount.trim() === '' ? (freeOn ? null : 0) : parseDinars(amount);
  const freeDirty =
    !!free &&
    (freeOn !== free.enabled || modes !== free.modes || (minimum ?? -1) !== free.minSubtotalMinor);
  const invalid =
    (same && !sameValid) || saves === 'invalid' || (freeOn && (minimum === null || minimum <= 0));
  const dirty = sameDirty || (saves !== 'invalid' && saves.length > 0) || freeDirty;
  const edited = (change: () => void) => {
    onEdit();
    change();
  };

  async function save() {
    if (invalid || typeof saves === 'string' || !free) return;
    setBusy(true);
    setFailure(null);
    try {
      if (sameDirty && homeMinor !== null) {
        await session.request('/api/v1/seller/delivery/all', {
          body: { homeFeeMinor: homeMinor, deskFeeMinor: deskMinor },
        });
      }
      // A few at a time, under the API's per-minute limit.
      for (let i = 0; i < saves.length; i += 4) {
        await Promise.all(
          saves
            .slice(i, i + 4)
            .map((s) =>
              session.request(`/api/v1/seller/delivery/${s.destinationId}`, { body: s.body }),
            ),
        );
      }
      if (freeDirty) {
        await session.request('/api/v1/seller/delivery/free-shipping', {
          // The wilayas chosen on the website stay as they are.
          body: {
            enabled: freeOn,
            minSubtotalMinor: minimum ?? 0,
            modes,
            wilayaIds: free.wilayaIds,
          },
        });
      }
      await onSaved();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        loading ? undefined : (
          <SaveBar>
            {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
            {savedNote && !dirty ? (
              <Notice tone="success">
                {words('Livraison enregistrée.', 'تم حفظ التوصيل.', 'Delivery saved.')}
              </Notice>
            ) : null}
            <Button
              label={t.common.save}
              variant="strong"
              busy={busy}
              saved={!dirty && !invalid}
              disabled={invalid}
              why={
                invalid
                  ? words(
                      'Indiquez des prix en DA (chiffres seulement).',
                      'أدخل الأسعار بالدينار (أرقام فقط).',
                      'Enter prices in DA (numbers only).',
                    )
                  : null
              }
              onPress={() => void save()}
            />
          </SaveBar>
        )
      }
    >
      {header}
      {loading ? null : (
        <>
          <Section title={words('Vos prix', 'أسعارك', 'Your prices')}>
            <Card>
              <SwitchRow
                value={same}
                label={words('Même prix partout', 'نفس السعر في كل مكان', 'Same price everywhere')}
                detail={
                  same
                    ? words(
                        'Pour toutes les wilayas que vous livrez ; vos prix par commune sont gardés.',
                        'لكل الولايات التي توصّل إليها؛ وتُحفظ أسعارك حسب البلدية.',
                        'For every wilaya you deliver to; your commune prices are kept.',
                      )
                    : words(
                        'Désactivé : un prix par wilaya, ci-dessous.',
                        'معطّل: سعر لكل ولاية، أدناه.',
                        'Off: one price per wilaya, below.',
                      )
                }
                onToggle={() => edited(() => setSame(!same))}
              />
              {same ? (
                <View style={styles.pair}>
                  <View style={styles.grow}>
                    <Field
                      label={words('À domicile (DA)', 'إلى المنزل (دج)', 'Home (DA)')}
                      value={home}
                      onChangeText={(v) => edited(() => setHome(v))}
                      keyboardType="decimal-pad"
                      error={home !== '' && homeMinor === null}
                    />
                  </View>
                  <View style={styles.grow}>
                    <Field
                      label={words('Au bureau (DA)', 'في المكتب (دج)', 'Office (DA)')}
                      hint={words('Vide : pas de bureau', 'فارغ: بدون مكتب', 'Empty: no office')}
                      value={desk}
                      onChangeText={(v) => edited(() => setDesk(v))}
                      keyboardType="decimal-pad"
                      error={desk.trim() !== '' && deskMinor === null}
                    />
                  </View>
                </View>
              ) : (
                <View>
                  <View style={styles.tableHead}>
                    <Text style={[styles.headText, styles.grow]}>
                      {words('Wilaya', 'الولاية', 'Wilaya')}
                    </Text>
                    <Text style={[styles.headText, styles.priceCol]}>
                      {words('Domicile', 'المنزل', 'Home')}
                    </Text>
                    <Text style={[styles.headText, styles.priceCol]}>
                      {words('Bureau', 'المكتب', 'Office')}
                    </Text>
                  </View>
                  {wilayas.map((w) => {
                    const rate = rateOf(w.id);
                    const edit = edits[w.id] ?? {
                      home: rate ? dinarsText(rate.shippingFeeMinor) : '',
                      desk:
                        rate?.stopDeskFeeMinor !== undefined
                          ? dinarsText(rate.stopDeskFeeMinor)
                          : '',
                    };
                    const change = (next: Partial<PriceEdit>) =>
                      edited(() => setEdits((all) => ({ ...all, [w.id]: { ...edit, ...next } })));
                    return (
                      <WilayaLine
                        key={w.id}
                        id={w.id}
                        label={w.label}
                        off={!rate || !rate.enabled}
                        edit={edit}
                        onHome={(v) => change({ home: v })}
                        onDesk={(v) => change({ desk: v })}
                      />
                    );
                  })}
                  {hasTest ? (
                    <WilayaLine id="test" label={t.checkout.testPlaces} off edit={null} />
                  ) : null}
                </View>
              )}
              {same ? null : (
                <Text style={text.muted}>
                  {words(
                    'Touchez une wilaya pour la couper, son délai, qui encaisse et les prix par commune.',
                    'المس ولاية لإيقافها، ومدتها، ومن يحصّل، وأسعار البلديات.',
                    'Tap a wilaya to switch it off, set its delay, who collects and commune prices.',
                  )}
                </Text>
              )}
            </Card>
          </Section>
          <Section title={words('Livraison gratuite', 'توصيل مجاني', 'Free shipping')}>
            <Card>
              <SwitchRow
                value={freeOn}
                label={words(
                  'Livraison gratuite dès un montant',
                  'توصيل مجاني ابتداءً من مبلغ',
                  'Free shipping from an amount',
                )}
                detail={words(
                  'Vos clients voient « Livraison gratuite dès … DA » ; elle s’applique au panier.',
                  'يرى زبائنك «توصيل مجاني ابتداءً من … دج»؛ ويُطبّق في السلة.',
                  'Customers see “Free shipping from … DA”; it applies in the cart.',
                )}
                onToggle={() => edited(() => setFreeOn(!freeOn))}
              />
              {freeOn ? (
                <>
                  <Field
                    label={words(
                      'Dès (DA d’achat chez vous)',
                      'ابتداءً من (دج)',
                      'From (DA spent at your shop)',
                    )}
                    value={amount}
                    onChangeText={(v) => edited(() => setAmount(v))}
                    keyboardType="decimal-pad"
                    placeholder="8000"
                    maxLength={12}
                    error={amount !== '' && (minimum === null || minimum <= 0)}
                  />
                  <Segmented<Modes>
                    options={[
                      ['BOTH', words('Domicile + bureau', 'منزل + مكتب', 'Home + office')],
                      ['HOME', words('Domicile', 'المنزل', 'Home')],
                      ['DESK', words('Bureau', 'المكتب', 'Office')],
                    ]}
                    value={modes}
                    onChange={(v) => edited(() => setModes(v))}
                  />
                  {free && free.wilayaIds.length > 0 ? (
                    <Text style={text.muted}>
                      {words(
                        `Seulement dans ${free.wilayaIds.length} wilaya(s), choisies sur l’Espace vendeur.`,
                        `فقط في ${free.wilayaIds.length} ولاية، تم اختيارها في فضاء البائع.`,
                        `Only in ${free.wilayaIds.length} wilaya(s), chosen on the Seller Center.`,
                      )}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}

function WilayaLine({
  id,
  label,
  off,
  edit,
  onHome,
  onDesk,
}: {
  readonly id: string;
  readonly label: string;
  readonly off: boolean;
  readonly edit: PriceEdit | null;
  readonly onHome?: (value: string) => void;
  readonly onDesk?: (value: string) => void;
}) {
  const { locale } = useI18n();
  const open = () => router.push(`/seller/delivery-wilaya/${id}`);
  return (
    <View style={styles.line}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={open}
        style={({ pressed }) => [styles.lineName, pressed && styles.pressed]}
      >
        <Text style={[styles.lineText, off && styles.offText]} numberOfLines={1}>
          {label}
        </Text>
        <Ionicons
          name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'}
          size={16}
          color={colors.muted}
        />
      </Pressable>
      {off || !edit ? (
        <Pressable onPress={open} style={styles.offCell}>
          <Text style={styles.offText}>
            {edit === null
              ? say(locale, ['Voir', 'عرض', 'Open'])
              : say(locale, ['Non livrée', 'غير موصّلة', 'Not delivered'])}
          </Text>
        </Pressable>
      ) : (
        <>
          <TextInput
            accessibilityLabel={`${label} — ${say(locale, ['domicile', 'المنزل', 'home'])}`}
            style={[styles.input, parseDinars(edit.home) === null && styles.inputBad]}
            value={edit.home}
            onChangeText={onHome}
            keyboardType="decimal-pad"
            maxLength={7}
          />
          <TextInput
            accessibilityLabel={`${label} — ${say(locale, ['bureau', 'المكتب', 'office'])}`}
            style={[
              styles.input,
              edit.desk.trim() !== '' && parseDinars(edit.desk) === null && styles.inputBad,
            ]}
            value={edit.desk}
            onChangeText={onDesk}
            keyboardType="decimal-pad"
            placeholder="—"
            maxLength={7}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pair: { flexDirection: 'row', gap: 10 },
  tableHead: { flexDirection: 'row', gap: 8, paddingBottom: 6 },
  headText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  priceCol: { width: 78 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 50,
    borderTopWidth: 1,
    borderTopColor: colors.page,
  },
  lineName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  lineText: { flex: 1, fontSize: 14, color: colors.ink },
  pressed: { opacity: 0.6 },
  offCell: { width: 164, minHeight: 44, justifyContent: 'center' },
  offText: { fontSize: 13, color: colors.muted },
  input: {
    width: 78,
    height: 40,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 8,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
  },
  inputBad: { borderColor: colors.danger, borderWidth: 2 },
});
