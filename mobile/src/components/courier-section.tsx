import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { PlacePicker, type Place } from '@/components/place-picker';
import { Text } from '@/components/text';
import { Button, Field, Notice, Section, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import {
  accountFor,
  connectBody,
  courierChoice,
  type CourierChoice,
  type CourierRow,
} from '@/lib/delivery-setup';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import { useRequest } from '@/lib/use-request';

const NAMES: Record<CourierChoice, readonly [string, string, string]> = {
  yalidine: ['Yalidine', 'Yalidine', 'Yalidine'],
  ecotrack: ['EcoTrack', 'EcoTrack', 'EcoTrack'],
  anderson: ['Anderson', 'Anderson', 'Anderson'],
  other: ['Autre', 'أخرى', 'Other'],
};

/**
 * « Votre transporteur » (approved mockup « Livraison simple », 2026-12-22): four chips; a
 * connected account shows as such, otherwise its keys are pasted here and checked by the courier.
 */
export function CourierSection({ wilayas }: { readonly wilayas: readonly Place[] }) {
  const { locale } = useI18n();
  const session = useSession();
  const couriers = useRequest('seller-couriers', () =>
    session.request<{ items: CourierRow[] }>('/api/v1/seller/couriers'),
  );
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const [picked, setPicked] = useState<CourierChoice | null>(null);
  const rows = couriers.data?.items ?? [];
  const choice = picked ?? courierChoice(rows);
  const account = accountFor(rows, choice);
  const name = say(locale, NAMES[choice]);

  return (
    <Section title={words('Votre transporteur', 'شركة التوصيل', 'Your courier')}>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {(Object.keys(NAMES) as CourierChoice[]).map((key) => {
          const on = key === choice;
          const linked = Boolean(accountFor(rows, key));
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setPicked(key)}
              style={[styles.chip, on && styles.chipOn]}
            >
              {linked ? (
                <Ionicons
                  name="checkmark-circle"
                  size={16}
                  color={on ? colors.card : colors.success}
                />
              ) : null}
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {say(locale, NAMES[key])}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {!couriers.data ? null : account ? (
        <Linked key={choice} row={account} name={name} onRemoved={() => void couriers.reload()} />
      ) : choice === 'other' ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>
            {words(
              'Autre transporteur : vous saisissez le numéro de suivi à la main en expédiant. Le client voit « le vendeur vous indique le bureau ».',
              'شركة توصيل أخرى: تُدخل رقم التتبع يدويًا عند الشحن. يرى الزبون «يُعلمك البائع بالمكتب».',
              'Other courier: you type the tracking number by hand when shipping. Customers see “the seller tells you the office”.',
            )}
          </Text>
        </View>
      ) : (
        <Connect
          key={choice}
          choice={choice}
          name={name}
          wilayas={wilayas}
          onConnected={() => void couriers.reload()}
        />
      )}
    </Section>
  );
}

function Linked({
  row,
  name,
  onRemoved,
}: {
  readonly row: CourierRow;
  readonly name: string;
  readonly onRemoved: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function remove() {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/couriers/${row.provider}/remove`, { body: {} });
      onRemoved();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <View style={[styles.note, styles.noteOk]}>
        <Ionicons name="checkmark" size={18} color={colors.success} />
        <Text style={[styles.noteText, styles.noteOkText]}>
          {row.provider === 'yalidine'
            ? words(
                `Compte ${name} relié : vos clients peuvent choisir leur bureau Yalidine, et le colis se crée en un geste depuis la commande.`,
                `حساب ${name} مربوط: يمكن لزبائنك اختيار مكتب Yalidine، ويُنشأ الطرد بلمسة من الطلب.`,
                `${name} account connected: customers can pick their Yalidine office, and the parcel is created in one tap from the order.`,
              )
            : words(
                `Compte ${name} relié : le colis se crée en un geste depuis la commande. Vous indiquez le bureau au client.`,
                `حساب ${name} مربوط: يُنشأ الطرد بلمسة من الطلب. وتُعلم الزبون بالمكتب.`,
                `${name} account connected: the parcel is created in one tap from the order. You tell the customer the office.`,
              )}
        </Text>
      </View>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={words('Retirer ce compte', 'إزالة هذا الحساب', 'Remove this account')}
        variant="secondary"
        busy={busy}
        onPress={() =>
          Alert.alert(
            words('Retirer ce compte ?', 'إزالة هذا الحساب؟', 'Remove this account?'),
            words(
              'Les colis déjà créés restent chez le transporteur.',
              'تبقى الطرود المنشأة لدى شركة التوصيل.',
              'Parcels already created stay with the courier.',
            ),
            [
              { text: t.catalog.cancel, style: 'cancel' },
              {
                text: words('Retirer', 'إزالة', 'Remove'),
                style: 'destructive',
                onPress: () => void remove(),
              },
            ],
          )
        }
      />
    </>
  );
}

function Connect({
  choice,
  name,
  wilayas,
  onConnected,
}: {
  readonly choice: CourierChoice;
  readonly name: string;
  readonly wilayas: readonly Place[];
  readonly onConnected: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const [apiId, setApiId] = useState('');
  const [token, setToken] = useState('');
  const [host, setHost] = useState('');
  const [from, setFrom] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const body = connectBody(choice, {
    apiId,
    token,
    host,
    fromWilayaCode: from?.id,
  });
  // Only two-digit wilayas can be a departure (test places have none).
  const departures = wilayas.filter((w) => /^[0-9]{2}$/.test(w.id));

  async function connect() {
    if (!body) return;
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/couriers', { body, timeoutMs: 30_000 });
      onConnected();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      {choice === 'yalidine' ? (
        <>
          <Field label="API ID" value={apiId} onChangeText={setApiId} autoCapitalize="none" />
          <PlacePicker
            label={words(
              'Wilaya de départ des colis',
              'ولاية انطلاق الطرود',
              'Wilaya parcels leave from',
            )}
            value={from}
            places={departures}
            onChange={setFrom}
          />
        </>
      ) : null}
      {choice === 'ecotrack' ? (
        <Field
          label={words(
            'Adresse de votre transporteur (ex. dhd.ecotrack.dz)',
            'عنوان شركة التوصيل (مثل dhd.ecotrack.dz)',
            'Your courier’s address (e.g. dhd.ecotrack.dz)',
          )}
          value={host}
          onChangeText={setHost}
          autoCapitalize="none"
        />
      ) : null}
      <Field
        label={
          choice === 'anderson'
            ? words(
                'Clé API Anderson (via EcoTrack)',
                'مفتاح API لـ Anderson (عبر EcoTrack)',
                'Anderson API key (through EcoTrack)',
              )
            : words('Jeton (token) API', 'رمز (token) API', 'API token')
        }
        value={token}
        onChangeText={setToken}
        autoCapitalize="none"
        secureTextEntry
        placeholder={words('Collez votre clé', 'الصق مفتاحك', 'Paste your key')}
      />
      {failure ? (
        <Notice tone="error">
          {failure === 'VALIDATION_FAILED'
            ? words(
                `${name} a refusé ces identifiants, ou ils sont mal copiés. Copiez-les à nouveau depuis votre espace ${name}.`,
                `رفضت ${name} هذه البيانات، أو نُسخت بشكل خاطئ. انسخها من جديد من حسابك لدى ${name}.`,
                `${name} refused these credentials, or they were copied wrong. Copy them again from your ${name} account.`,
              )
            : errorMessage(t, failure)}
        </Notice>
      ) : null}
      <Button
        label={
          busy
            ? words('Vérification…', 'جارٍ التحقق…', 'Checking…')
            : words('Vérifier et relier', 'تحقّق واربط', 'Check and connect')
        }
        busy={busy}
        disabled={!body}
        onPress={() => void connect()}
      />
      <Text style={text.muted}>
        {words(
          'Vos identifiants sont vérifiés auprès du transporteur, chiffrés, et ne sont plus jamais affichés.',
          'يتم التحقق من بياناتك لدى شركة التوصيل وتشفيرها، ولا تُعرض مجددًا أبدًا.',
          'Your credentials are checked with the courier, encrypted, and never shown again.',
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  chipTextOn: { color: colors.card },
  note: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
  },
  noteOk: { backgroundColor: '#e7f6ee', borderColor: '#b6e2c8' },
  noteText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.muted },
  noteOkText: { color: '#14532d' },
  form: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
});
