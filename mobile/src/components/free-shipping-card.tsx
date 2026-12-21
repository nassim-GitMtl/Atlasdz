import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';

import { Text } from '@/components/text';
import { Button, Card, Checkbox, Field, Notice, Segmented, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { parseDinars } from '@/lib/quick-edit';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { useRequest } from '@/lib/use-request';

type Modes = 'BOTH' | 'HOME' | 'DESK';
type FreeShipping = {
  enabled: boolean;
  minSubtotalMinor: number;
  modes: Modes;
  wilayaIds: string[];
};

/** « Livraison gratuite dès X DA » (owner, 2026-12-12), in the shop's Livraison screen. */
export function FreeShippingCard() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const current = useRequest('free-shipping', () =>
    session.request<FreeShipping>('/api/v1/seller/delivery/free-shipping'),
  );
  const [enabled, setEnabled] = useState(false);
  const [amount, setAmount] = useState('');
  const [modes, setModes] = useState<Modes>('BOTH');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const data = current.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (data && !loaded) {
    setLoaded(true);
    setEnabled(data.enabled);
    setModes(data.modes);
    if (data.minSubtotalMinor > 0) setAmount(String(data.minSubtotalMinor / 100));
  }
  const minimum = amount.trim() === '' ? (enabled ? undefined : 0) : parseDinars(amount);
  const saveState = useSaved({ enabled, amount, modes }, loaded);

  async function save() {
    if (minimum === undefined || !data) return;
    setBusy(true);
    setFailure(null);
    setSaved(false);
    const sent = saveState.values;
    try {
      await session.request('/api/v1/seller/delivery/free-shipping', {
        // The wilayas chosen on the website stay as they are.
        body: { enabled, minSubtotalMinor: minimum, modes, wilayaIds: data.wilayaIds },
      });
      setSaved(true);
      saveState.markSaved(sent);
      await current.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;
  return (
    <Card>
      <Text style={text.heading}>
        {words('Livraison gratuite', 'توصيل مجاني', 'Free shipping')}
      </Text>
      <Text style={text.muted}>
        {words(
          'Vos clients voient « Livraison gratuite dès … DA » sur vos produits ; elle s’applique au panier.',
          'يرى زبائنك «توصيل مجاني ابتداءً من … دج» على منتجاتك؛ ويُطبّق في السلة.',
          'Customers see “Free shipping from … DA” on your products; it applies in the cart.',
        )}
      </Text>
      <Checkbox
        checked={enabled}
        label={words(
          'Activer la livraison gratuite',
          'تفعيل التوصيل المجاني',
          'Turn on free shipping',
        )}
        onToggle={() => {
          setSaved(false);
          setEnabled((now) => !now);
        }}
      />
      <Field
        label={words(
          'Dès (DA d’achat chez vous)',
          'ابتداءً من (دج)',
          'From (DA spent at your shop)',
        )}
        value={amount}
        onChangeText={(value) => {
          setSaved(false);
          setAmount(value);
        }}
        keyboardType="decimal-pad"
        placeholder="5000"
        maxLength={12}
      />
      <Segmented<Modes>
        options={[
          ['BOTH', words('Domicile + bureau', 'منزل + مكتب', 'Home + office')],
          ['HOME', words('Domicile', 'المنزل', 'Home')],
          ['DESK', words('Bureau', 'المكتب', 'Office')],
        ]}
        value={modes}
        onChange={(value) => {
          setSaved(false);
          setModes(value);
        }}
      />
      {data.wilayaIds.length > 0 ? (
        <Text style={text.muted}>
          {words(
            `Seulement dans ${data.wilayaIds.length} wilaya(s), choisies sur l’Espace vendeur.`,
            `فقط في ${data.wilayaIds.length} ولاية، تم اختيارها في فضاء البائع.`,
            `Only in ${data.wilayaIds.length} wilaya(s), chosen on the Seller Center.`,
          )}
        </Text>
      ) : null}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {saved ? (
        <Notice tone="success">
          {words(
            'Livraison gratuite enregistrée.',
            'تم حفظ التوصيل المجاني.',
            'Free shipping saved.',
          )}
        </Notice>
      ) : null}
      <Button
        label={words('Enregistrer', 'حفظ', 'Save')}
        busy={busy}
        saved={saveState.saved}
        disabled={minimum === undefined}
        why={words('Indiquez un montant en DA.', 'أدخل مبلغًا بالدينار.', 'Enter an amount in DA.')}
        onPress={() => void save()}
      />
    </Card>
  );
}
