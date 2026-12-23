import { useState } from 'react';
import { useSaved } from '@/lib/use-saved';

import { router } from 'expo-router';
import {
  Button,
  Card,
  Field,
  ListRow,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
  Section,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { ShopProfile } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** Shop description counted as filled in by the set-up steps (French and Arabic). */
const DESCRIPTION_MIN = 40;
const multiline = { minHeight: 120, textAlignVertical: 'top' } as const;

/**
 * « Présentation de la boutique » (owner, 2026-12-11: everything in the app too): name and
 * descriptions; the Atlas DZ team approves each change before customers see it.
 */
export default function SellerProfileScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const profile = useRequest('seller-profile', () =>
    session.request<ShopProfile>('/api/v1/seller/profile'),
  );
  const [form, setForm] = useState({ name: '', fr: '', ar: '', en: '' });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  // Shown next to the button after sending (owner, 2026-12-12: every save says what happened).
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const data = profile.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (data && !loaded) {
    setLoaded(true);
    const base = data.pending ?? data.current;
    setForm({
      name: base.name,
      fr: base.description.fr,
      ar: base.description.ar,
      en: base.description.en ?? '',
    });
  }
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((now) => ({ ...now, [key]: value }));
  const count = (value: string) => {
    const n = value.trim().length;
    return n >= DESCRIPTION_MIN
      ? `${n} / ${DESCRIPTION_MIN} ✓`
      : words(
          `${n} / ${DESCRIPTION_MIN} caractères minimum`,
          `${n} / ${DESCRIPTION_MIN} حرفًا على الأقل`,
          `${n} / ${DESCRIPTION_MIN} characters minimum`,
        );
  };
  const valid =
    loaded &&
    form.name.trim().length >= 2 &&
    form.fr.trim().length >= DESCRIPTION_MIN &&
    form.ar.trim().length >= DESCRIPTION_MIN;

  const saveState = useSaved(form, loaded);

  async function save() {
    setBusy(true);
    setFailure(null);
    setSent(false);
    const values = saveState.values;
    try {
      await session.request('/api/v1/seller/profile', {
        body: {
          name: form.name.trim(),
          description: {
            fr: form.fr.trim(),
            ar: form.ar.trim(),
            ...(form.en.trim() ? { en: form.en.trim() } : {}),
          },
        },
      });
      setSent(true);
      saveState.markSaved(values);
      await profile.reload();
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
            label={words('Envoyer pour validation', 'إرسال للمراجعة', 'Send for approval')}
            busy={busy}
            saved={saveState.saved}
            disabled={!valid}
            why={
              !loaded
                ? null
                : form.name.trim().length < 2
                  ? words(
                      'Il manque le nom de la boutique.',
                      'ينقص اسم المتجر.',
                      'The shop name is missing.',
                    )
                  : words(
                      `Il faut au moins ${DESCRIPTION_MIN} caractères dans chaque présentation (français et arabe).`,
                      `يلزم ${DESCRIPTION_MIN} حرفًا على الأقل في كل تقديم (فرنسية وعربية).`,
                      `Each presentation needs at least ${DESCRIPTION_MIN} characters (French and Arabic).`,
                    )
            }
            onPress={() => void save()}
          />
        </SaveBar>
      }
    >
      <ScreenHeader
        subtitle={words(
          'Nom et présentation affichés sur votre page boutique. Chaque modification est vérifiée par l’équipe Atlas DZ avant d’être publiée.',
          'الاسم والتقديم المعروضان في صفحة متجرك. يراجع فريق Atlas DZ كل تعديل قبل نشره.',
          'Name and presentation shown on your shop page. The Atlas DZ team checks each change before publishing it.',
        )}
      />
      <LoadState
        loading={profile.loading && !data}
        error={data ? undefined : profile.error}
        onRetry={() => void profile.reload()}
      />
      {data?.pending ? (
        <Notice tone="info">
          {words(
            'Une modification attend la validation d’Atlas DZ.',
            'هناك تعديل في انتظار موافقة Atlas DZ.',
            'A change is waiting for Atlas DZ approval.',
          )}
        </Notice>
      ) : null}
      {data?.last?.status === 'REFUSED' && data.last.reason ? (
        <Notice tone="error">{data.last.reason}</Notice>
      ) : null}
      <Section title={words('Nom', 'الاسم', 'Name')}>
        <Card>
          <Field
            label={words('Nom de la boutique', 'اسم المتجر', 'Shop name')}
            value={form.name}
            onChangeText={set('name')}
            maxLength={160}
          />
        </Card>
      </Section>
      <Section title={words('Présentation', 'التقديم', 'Presentation')}>
        <Card>
          <Field
            label={words('Présentation (français)', 'التقديم (بالفرنسية)', 'Presentation (French)')}
            value={form.fr}
            onChangeText={set('fr')}
            hint={count(form.fr)}
            multiline
            maxLength={8000}
            style={multiline}
          />
          <Field
            label={words('Présentation (arabe)', 'التقديم (بالعربية)', 'Presentation (Arabic)')}
            value={form.ar}
            onChangeText={set('ar')}
            hint={count(form.ar)}
            multiline
            maxLength={8000}
            style={multiline}
          />
          <Field
            label={words(
              'Présentation (anglais, facultatif)',
              'التقديم (بالإنجليزية، اختياري)',
              'Presentation (English, optional)',
            )}
            value={form.en}
            onChangeText={set('en')}
            multiline
            maxLength={8000}
            style={multiline}
          />
        </Card>
      </Section>
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {sent ? (
        <Notice tone="success">
          {words(
            'Envoyé pour validation. Vos clients voient la version actuelle jusqu’à l’accord d’Atlas DZ.',
            'أُرسل للمراجعة. يرى زبائنك النسخة الحالية حتى موافقة Atlas DZ.',
            'Sent for approval. Customers see the current version until Atlas DZ approves.',
          )}
        </Notice>
      ) : null}
      {/* The shop's networks show under its name on its page (owner, 2026-12-23). */}
      <Section title={words('Réseaux sociaux', 'مواقع التواصل', 'Social networks')}>
        <Card>
          <ListRow
            icon="logo-instagram"
            label={words(
              'Instagram, Facebook, TikTok',
              'إنستغرام، فيسبوك، تيك توك',
              'Instagram, Facebook, TikTok',
            )}
            onPress={() => router.push('/seller/socials')}
          />
        </Card>
      </Section>
    </Screen>
  );
}
