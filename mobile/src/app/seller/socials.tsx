import { useState } from 'react';

import {
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { socialHandle } from '@/lib/socials';
import { errorMessage } from '@/lib/strings';
import { useRequest } from '@/lib/use-request';
import { useSaved } from '@/lib/use-saved';

type Network = 'instagram' | 'facebook' | 'tiktok';
type Socials = Record<Network, string | null>;

const NETWORKS: readonly { key: Network; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: '@votre_compte' },
  { key: 'facebook', label: 'Facebook', placeholder: 'facebook.com/votre.page' },
  { key: 'tiktok', label: 'TikTok', placeholder: '@votre_compte' },
];
const EMPTY: Record<Network, string> = { instagram: '', facebook: '', tiktok: '' };

/**
 * « Réseaux sociaux » (owner, 2026-12-22, as on the Seller Center): Instagram, Facebook and
 * TikTok on the shop's page. Only the ones filled in show there, each linked to the network's own
 * site; a name or a link to that network is kept as the account name, anything else is refused.
 */
export default function SellerSocialsScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const account = useRequest('seller-socials', () =>
    session.request<{ socials?: Partial<Socials> | null }>('/api/v1/seller/account'),
  );
  const [text, setText] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const current = account.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (current && !loaded) {
    setLoaded(true);
    setText({
      instagram: current.socials?.instagram ?? '',
      facebook: current.socials?.facebook ?? '',
      tiktok: current.socials?.tiktok ?? '',
    });
  }
  const handles = {
    instagram: socialHandle('instagram', text.instagram),
    facebook: socialHandle('facebook', text.facebook),
    tiktok: socialHandle('tiktok', text.tiktok),
  };
  const refused = NETWORKS.filter((network) => handles[network.key] === undefined);
  const form = useSaved(text, loaded);

  async function save() {
    setBusy(true);
    setFailure(null);
    setDone(false);
    try {
      const body: Socials = {
        instagram: handles.instagram ?? null,
        facebook: handles.facebook ?? null,
        tiktok: handles.tiktok ?? null,
      };
      const result = await session.request<{ socials: Socials }>('/api/v1/seller/account/socials', {
        body,
      });
      // The fields now show the account names that were kept (a pasted link becomes its name).
      const kept = {
        instagram: result.socials.instagram ?? '',
        facebook: result.socials.facebook ?? '',
        tiktok: result.socials.tiktok ?? '',
      };
      setText(kept);
      form.markSaved(kept);
      setDone(true);
      await account.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <SaveBar>
          <Button
            label={words('Enregistrer', 'حفظ', 'Save')}
            busy={busy}
            saved={form.saved}
            disabled={!loaded || refused.length > 0}
            why={
              refused.length > 0
                ? words(
                    `À corriger : ${refused.map((network) => network.label).join(', ')}.`,
                    `يجب تصحيح: ${refused.map((network) => network.label).join('، ')}.`,
                    `To fix: ${refused.map((network) => network.label).join(', ')}.`,
                  )
                : undefined
            }
            onPress={() => void save()}
          />
        </SaveBar>
      }
    >
      <ScreenHeader
        subtitle={words(
          'Facultatif. Seuls les réseaux remplis s’affichent sur votre boutique.',
          'اختياري. تظهر في متجرك الشبكات المملوءة فقط.',
          'Optional. Only the networks you fill in show on your shop.',
        )}
      />
      <LoadState
        loading={account.loading && !current}
        error={current ? undefined : account.error}
        onRetry={() => void account.reload()}
      />
      <Card>
        {NETWORKS.map((network) => {
          const wrong = handles[network.key] === undefined;
          return (
            <Field
              key={network.key}
              label={network.label}
              value={text[network.key]}
              onChangeText={(value) => {
                setDone(false);
                setText((previous) => ({ ...previous, [network.key]: value }));
              }}
              placeholder={network.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={200}
              editable={loaded}
              error={wrong}
              hint={
                wrong
                  ? words(
                      `Nom de compte ${network.label} ou lien ${network.label} attendu.`,
                      `يجب إدخال اسم حساب ${network.label} أو رابط ${network.label}.`,
                      `A ${network.label} account name or ${network.label} link is expected.`,
                    )
                  : undefined
              }
            />
          );
        })}
        <Notice>
          {words(
            'Votre nom d’utilisateur (@…) ou le lien de votre page.',
            'اسم المستخدم (@…) أو رابط صفحتك.',
            'Your username (@…) or the link to your page.',
          )}
        </Notice>
      </Card>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {done ? (
        <Notice tone="success">
          {words('Réseaux enregistrés.', 'تم حفظ الشبكات.', 'Networks saved.')}
        </Notice>
      ) : null}
    </Screen>
  );
}
