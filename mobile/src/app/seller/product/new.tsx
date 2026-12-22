import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Photo } from '@/components/photo';
import { Text } from '@/components/text';

import { PlacePicker, type Place } from '@/components/place-picker';
import {
  Button,
  Card,
  Checkbox,
  Field,
  LoadState,
  Notice,
  SaveBar,
  Screen,
  ScreenHeader,
  Section,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { formatTime, localized } from '@/lib/format';
import { readJson, removeJson as removeDraft, writeJson } from '@/lib/local-store';
import { optionsProblem, VariantPicker, type Options } from '@/components/variant-picker';
import {
  MAX_PROPOSAL_PHOTOS,
  photoBytes,
  pickPhoto,
  PROPOSAL_PHOTO_SIDE,
  type PhotoSource,
} from '@/lib/photo';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { CatalogCategory, ProductSpecKey, ProductSubmission } from '@/lib/types';
import { colors } from '@/lib/theme';
import { useRequest } from '@/lib/use-request';
import { newRequestId } from '@/lib/uuid';
import { SPEC_KEYS } from '@/lib/specs';
import { DESCRIPTION_MIN, NO_BRAND } from '@/lib/product-check';
import { CatalogSearch } from '@/components/catalog-search';

/** Only the languages written in. */
const present = (texts: Record<'fr' | 'ar' | 'en', string>) =>
  Object.fromEntries(
    Object.entries(texts)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value !== ''),
  );

/** What a draft on this phone holds (owner, 2026-12-11). */
interface Draft {
  readonly category: Place | null;
  readonly form: { titleFr: string; titleAr: string; descFr: string; descAr: string };
  readonly english: { title: string; description: string };
  readonly specs: Partial<Record<ProductSpecKey, string>>;
  readonly options: Options;
  readonly photos: string[];
}

const multiline = { minHeight: 110, textAlignVertical: 'top' as const, paddingTop: 12 };

/**
 * A new product for the shared catalogue, in French and Arabic, reviewed by the team. With
 * `?revision=<id>` the same form opens an approved product filled in and sends a change
 * (« Proposer une modification »), also reviewed; photos are managed on the product screen.
 */
export default function NewProductScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  // `copy`: « Dupliquer » (owner, 2026-12-11), a new product starting from one of the shop's.
  const { revision, copy } = useLocalSearchParams<{ revision?: string; copy?: string }>();
  const startFrom = revision ?? copy;
  const original = useRequest(startFrom ? `submission:${startFrom}` : null, () =>
    session.request<ProductSubmission>(
      `/api/v1/seller/products/${encodeURIComponent(startFrom ?? '')}`,
    ),
  );
  // « Vous vendez déjà ce produit ? »: a new product starts with a catalogue search.
  const [creating, setCreating] = useState(Boolean(startFrom));
  // Draft kept on this phone (owner, 2026-12-11): texts, options and photos, never lost.
  const draftKey = `atlas.product-draft${copy ? `.copy.${copy}` : ''}`;
  const categories = useRequest('categories', () =>
    session.request<{ items: CatalogCategory[] }>('/api/v1/seller/products/categories'),
  );
  const [category, setCategory] = useState<Place | null>(null);
  const [form, setForm] = useState({ titleFr: '', titleAr: '', descFr: '', descAr: '' });
  // Optional English texts: English screens fall back to French without them.
  const [english, setEnglish] = useState({ title: '', description: '' });
  const [requestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const [specs, setSpecs] = useState<Partial<Record<ProductSpecKey, string>>>({});
  // Options (colours, sizes, styles, or two at once): each is priced and stocked separately.
  const [options, setOptions] = useState<Options>({ kind: '', labels: [] });
  const [pickerKey, setPickerKey] = useState(0);
  // Missing fields are listed when the seller taps send (owner, 2026-12-11).
  const [tried, setTried] = useState(false);
  // « Aidez-moi » and the folded « Plus de détails ».
  const [help, setHelp] = useState(false);
  const [more, setMore] = useState(false);
  const main = locale === 'ar' ? 'Ar' : 'Fr';
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // 1 or 2 photos go with the proposal (staff cannot approve a new product without one).
  const [photos, setPhotos] = useState<string[]>([]);
  const [denied, setDenied] = useState(false);
  // A change starts from the product as approved (once, when it has loaded).
  const [filled, setFilled] = useState(false);
  const source = original.data;
  // Filled once, while rendering, when the data arrives (no effect needed).
  if (source && !filled) {
    setFilled(true);
    setCategory({ id: source.category.id, label: localized(source.category.title, locale) });
    // A copy is a new product: its name is marked so the seller changes it.
    const mark = copy
      ? locale === 'ar'
        ? ' (نسخة)'
        : locale === 'en'
          ? ' (copy)'
          : ' (copie)'
      : '';
    setForm({
      titleFr: `${source.title.fr}${mark}`,
      titleAr: `${source.title.ar}${mark}`,
      descFr: source.description.fr,
      descAr: source.description.ar,
    });
    setEnglish({ title: source.title.en ?? '', description: source.description.en ?? '' });
    setSpecs(Object.fromEntries((source.specs ?? []).map((spec) => [spec.key, spec.value])));
    if (source.variants) {
      setOptions({ kind: source.variants.kind, labels: source.variants.labels });
      setPickerKey((key) => key + 1);
    }
  }

  const [restored, setRestored] = useState(Boolean(revision));
  useEffect(() => {
    if (revision) return;
    let alive = true;
    void readJson<Draft | null>(draftKey, null).then((draft) => {
      if (!alive) return;
      if (draft) {
        setCreating(true);
        setCategory(draft.category);
        setForm(draft.form);
        setEnglish(draft.english);
        setSpecs(draft.specs);
        setOptions(draft.options);
        setPickerKey((key) => key + 1);
        setPhotos(draft.photos);
      }
      setRestored(true);
    });
    return () => {
      alive = false;
    };
  }, [draftKey, revision]);
  const draft: Draft = { category, form, english, specs, options, photos };
  const draftJson = JSON.stringify(draft);
  useEffect(() => {
    // Saved as the seller types, once the earlier draft has been read back.
    if (!restored || revision || !creating) return;
    const kept = JSON.parse(draftJson) as Draft;
    const hasContent =
      Boolean(kept.category) ||
      Object.values(kept.form).some(Boolean) ||
      Object.values(kept.specs).some(Boolean) ||
      kept.options.kind !== '' ||
      kept.photos.length > 0;
    // An empty form is no draft: the next visit starts with the catalogue search again.
    if (hasContent) void writeJson(draftKey, kept);
  }, [draftJson, draftKey, restored, revision, creating]);
  const saveDraft = () => {
    void writeJson(draftKey, draft);
    setSavedAt(formatTime(new Date().toISOString(), locale));
  };
  const restart = () => {
    void removeDraft(draftKey);
    setCategory(null);
    setForm({ titleFr: '', titleAr: '', descFr: '', descAr: '' });
    setEnglish({ title: '', description: '' });
    setSpecs({});
    setOptions({ kind: '', labels: [] });
    setPickerKey((key) => key + 1);
    setPhotos([]);
    setTried(false);
  };

  async function addPhoto(source: PhotoSource) {
    setDenied(false);
    const picked = await pickPhoto(source, PROPOSAL_PHOTO_SIDE);
    if (picked === 'denied') setDenied(true);
    else if (picked !== null)
      setPhotos((current) => [...current, picked].slice(0, MAX_PROPOSAL_PHOTOS));
  }

  async function submit() {
    if (!category) return;
    setBusy(true);
    setFailure(null);
    try {
      // The request id makes a retried submission land once.
      const created = await session.request<ProductSubmission>('/api/v1/seller/products', {
        body: {
          requestId,
          ...(revision ? { revisionOfSubmissionId: revision } : {}),
          categoryId: category.id,
          // One language is enough; empty ones are left out (owner, 2026-12-11).
          title: present({ fr: form.titleFr, ar: form.titleAr, en: english.title }),
          description: present({
            fr: form.descFr,
            ar: form.descAr,
            en: english.description,
          }),
          ...(help ? { helpRequested: true } : {}),
          // Only what the seller filled in is sent; empty characteristics stay unpublished.
          specs: SPEC_KEYS.flatMap((key) => {
            const value = specs[key]?.trim();
            return value ? [{ key, value }] : [];
          }),
          ...(options.kind ? { variants: { kind: options.kind, labels: options.labels } } : {}),
        },
      });
      // A photo that fails here shows as missing on the proposal, where it can be added again.
      for (const photo of photos) {
        try {
          await session.request(`/api/v1/seller/product-submissions/${created.id}/photos`, {
            rawBody: await photoBytes(photo),
            contentType: 'image/jpeg',
            timeoutMs: 60_000,
          });
        } catch {
          // Shown on the next screen.
        }
      }
      if (!revision) await removeDraft(draftKey);
      router.replace(`/seller/product/${created.id}`);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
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
  const noBrand = specs.brand === NO_BRAND;
  // Everything still missing or wrong, listed when the seller taps send (owner, 2026-12-11).
  const required = words('à remplir', 'مطلوب', 'required');
  const short = (value: string) =>
    words(
      `${value.trim().length} / ${DESCRIPTION_MIN} caractères`,
      `${value.trim().length} / ${DESCRIPTION_MIN} حرفًا`,
      `${value.trim().length} / ${DESCRIPTION_MIN} characters`,
    );
  const issues = [
    !revision && photos.length === 0
      ? { key: 'photos', label: t.catalog.proposalPhotos, message: required }
      : null,
    !category ? { key: 'category', label: t.catalog.category, message: required } : null,
    !form.titleFr.trim() && !form.titleAr.trim()
      ? {
          key: 'title',
          label: main === 'Ar' ? t.catalog.titleAr : t.catalog.titleFr,
          message: required,
        }
      : null,
    !help && Math.max(form.descFr.trim().length, form.descAr.trim().length) < DESCRIPTION_MIN
      ? {
          key: 'description',
          label: main === 'Ar' ? t.catalog.descAr : t.catalog.descFr,
          message: short(main === 'Ar' ? form.descAr : form.descFr),
        }
      : null,
    optionsProblem(options)
      ? {
          key: 'options',
          label: t.variants.kind,
          message: words('2 à 30 options', 'من 2 إلى 30 خيارًا', '2 to 30 options'),
        }
      : null,
  ].filter((issue): issue is { key: string; label: string; message: string } => issue !== null);
  const problem = (key: string) =>
    tried ? issues.find((issue) => issue.key === key)?.message : undefined;
  const send = () => {
    if (issues.length > 0) setTried(true);
    else void submit();
  };
  if (!creating)
    return (
      <Screen>
        <CatalogSearch onCreate={() => setCreating(true)} />
      </Screen>
    );
  return (
    <Screen
      footer={
        <SaveBar>
          <Button
            label={
              revision
                ? words('Proposer la modification', 'اقتراح التعديل', 'Propose the change')
                : t.catalog.submit
            }
            busy={busy}
            onPress={send}
          />
        </SaveBar>
      }
    >
      {revision ? (
        <Stack.Screen
          options={{ title: words('Modifier le produit', 'تعديل المنتج', 'Edit the product') }}
        />
      ) : null}
      <ScreenHeader subtitle={t.catalog.reviewNote} />
      {revision ? (
        <LoadState
          loading={original.loading && !source}
          error={source ? undefined : original.error}
          onRetry={() => void original.reload()}
        />
      ) : null}
      <LoadState
        loading={categories.loading && !categories.data}
        error={categories.data ? undefined : categories.error}
        onRetry={() => void categories.reload()}
      />
      <Section title={words('Infos', 'المعلومات', 'Details')}>
        <Card>
          <PlacePicker
            label={t.catalog.category}
            value={category}
            places={(categories.data?.items ?? []).map((item) => ({
              id: item.id,
              label: localized(item.title, locale),
            }))}
            onChange={setCategory}
          />
          {/* One language is enough (owner, 2026-12-11): the screen's language, the other below. */}
          <Field
            label={main === 'Ar' ? t.catalog.titleAr : t.catalog.titleFr}
            value={main === 'Ar' ? form.titleAr : form.titleFr}
            onChangeText={set(main === 'Ar' ? 'titleAr' : 'titleFr')}
            maxLength={500}
            error={Boolean(problem('title'))}
            hint={problem('title')}
          />
          <Field
            label={main === 'Ar' ? t.catalog.descAr : t.catalog.descFr}
            value={main === 'Ar' ? form.descAr : form.descFr}
            onChangeText={set(main === 'Ar' ? 'descAr' : 'descFr')}
            hint={help ? undefined : count(main === 'Ar' ? form.descAr : form.descFr)}
            error={Boolean(problem('description'))}
            multiline
            maxLength={8000}
            style={multiline}
          />
          <Checkbox
            checked={help}
            label={words(
              'Aidez-moi : l’équipe Atlas DZ écrit la description (vous serez prévenu).',
              'ساعدني: يكتب فريق Atlas DZ الوصف (ستصلك إشعار).',
              'Help me: the Atlas DZ team writes the description (you will be notified).',
            )}
            onToggle={() => setHelp((now) => !now)}
          />
          <Button
            label={
              more
                ? words('Masquer les détails', 'إخفاء التفاصيل', 'Hide details')
                : words(
                    'Plus de détails (facultatif) : autre langue, marque, modèle…',
                    'تفاصيل أخرى (اختياري): لغة أخرى، العلامة، الطراز…',
                    'More details (optional): other language, brand, model…',
                  )
            }
            variant="secondary"
            onPress={() => setMore((now) => !now)}
          />
          {more ? (
            <>
              <Text style={text.muted}>
                {words(
                  'Une seule langue suffit : l’équipe Atlas DZ ajoute l’autre avant la validation.',
                  'لغة واحدة تكفي: يضيف فريق Atlas DZ الأخرى قبل الموافقة.',
                  'One language is enough: the Atlas DZ team adds the other before approval.',
                )}
              </Text>
              <Field
                label={main === 'Ar' ? t.catalog.titleFr : t.catalog.titleAr}
                value={main === 'Ar' ? form.titleFr : form.titleAr}
                onChangeText={set(main === 'Ar' ? 'titleFr' : 'titleAr')}
                maxLength={500}
              />
              <Field
                label={main === 'Ar' ? t.catalog.descFr : t.catalog.descAr}
                value={main === 'Ar' ? form.descFr : form.descAr}
                onChangeText={set(main === 'Ar' ? 'descFr' : 'descAr')}
                multiline
                maxLength={8000}
                style={multiline}
              />
              <Text style={text.heading}>
                {words('Marque et modèle', 'العلامة والطراز', 'Brand and model')}
              </Text>
              <Text style={text.muted}>
                {words(
                  'Les clients cherchent souvent par marque et modèle.',
                  'يبحث الزبائن غالبًا بالعلامة والطراز.',
                  'Customers often search by brand and model.',
                )}
              </Text>
              <Checkbox
                checked={noBrand}
                label={words(
                  'Sans marque / fait main',
                  'بدون علامة / صنع يدوي',
                  'No brand / handmade',
                )}
                onToggle={() =>
                  setSpecs((current) => ({ ...current, brand: noBrand ? '' : NO_BRAND }))
                }
              />
              <Field
                label={t.specs.brand}
                value={specs.brand ?? ''}
                editable={!noBrand}
                onChangeText={(brand) => setSpecs((current) => ({ ...current, brand }))}
                maxLength={120}
              />
              <Field
                label={t.specs.model}
                value={specs.model ?? ''}
                hint={
                  noBrand
                    ? words(
                        'Votre référence, ex. Carafe fleur 6 verres',
                        'مرجعك، مثال: إبريق زهور 6 كؤوس',
                        'Your reference, e.g. Flower carafe 6 glasses',
                      )
                    : undefined
                }
                onChangeText={(model) => setSpecs((current) => ({ ...current, model }))}
                maxLength={120}
              />
              <Field
                label={t.catalog.titleEn}
                value={english.title}
                onChangeText={(title) => setEnglish((current) => ({ ...current, title }))}
                maxLength={500}
              />
              <Field
                label={t.catalog.descEn}
                value={english.description}
                onChangeText={(description) =>
                  setEnglish((current) => ({ ...current, description }))
                }
                multiline
                maxLength={8000}
                style={multiline}
              />
              <Text style={text.heading}>{t.specs.formTitle}</Text>
              <Text style={text.muted}>{t.specs.formNote}</Text>
              {SPEC_KEYS.filter((key) => key !== 'brand' && key !== 'model').map((key) => (
                <Field
                  key={key}
                  label={t.specs[key]}
                  value={specs[key] ?? ''}
                  onChangeText={(value) => setSpecs((current) => ({ ...current, [key]: value }))}
                  maxLength={120}
                />
              ))}
            </>
          ) : null}
        </Card>
      </Section>
      <Section title={t.variants.kind}>
        <Card>
          <Text style={text.muted}>
            {words(
              'Plusieurs couleurs, tailles ou modèles ? Touchez les valeurs ou ajoutez les vôtres ; avec deux types, chaque combinaison devient une option.',
              'عدة ألوان أو مقاسات أو طرازات؟ اختر القيم أو أضف قيمك؛ مع نوعين تصبح كل تركيبة خيارًا.',
              'Several colours, sizes or styles? Tap the values or add your own; with two kinds, each combination becomes an option.',
            )}
          </Text>
          <VariantPicker key={pickerKey} value={options} onChange={setOptions} />
        </Card>
      </Section>
      {revision ? null : (
        <Section title={t.catalog.proposalPhotos}>
          <Card>
            <Text style={text.muted}>{t.catalog.proposalNote}</Text>
            {denied ? <Notice tone="error">{t.catalog.permission}</Notice> : null}
            {photos.map((photo, index) => (
              <View key={photo} style={styles.photoRow}>
                <Photo
                  uri={photo}
                  label={`${t.catalog.proposalPhotos} ${index + 1}`}
                  style={styles.thumb}
                />
                <View style={styles.photoActions}>
                  <Button
                    label={t.catalog.removeExtra}
                    variant="secondary"
                    disabled={busy}
                    onPress={() => setPhotos((current) => current.filter((item) => item !== photo))}
                  />
                </View>
              </View>
            ))}
            {photos.length < MAX_PROPOSAL_PHOTOS ? (
              <>
                <Button
                  label={t.catalog.takePhoto}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void addPhoto('camera')}
                />
                <Button
                  label={t.catalog.choosePhoto}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void addPhoto('library')}
                />
              </>
            ) : null}
          </Card>
        </Section>
      )}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {tried && issues.length > 0 ? (
        <Notice tone="error">
          {words(
            `${issues.length} chose(s) à corriger avant l’envoi :`,
            `${issues.length} أمور يجب تصحيحها قبل الإرسال:`,
            `${issues.length} thing(s) to fix before sending:`,
          )}
          {issues.map((issue) => `\n• ${issue.label} : ${issue.message}`).join('')}
        </Notice>
      ) : null}
      {revision ? null : (
        <>
          <Button
            label={words('Enregistrer le brouillon', 'حفظ المسودة', 'Save draft')}
            variant="secondary"
            onPress={saveDraft}
          />
          <Text style={text.muted}>
            {savedAt
              ? words(
                  `Brouillon enregistré sur ce téléphone à ${savedAt}.`,
                  `حُفظت المسودة على هذا الهاتف على ${savedAt}.`,
                  `Draft saved on this phone at ${savedAt}.`,
                )
              : words(
                  'Vos textes, options et photos sont gardés sur ce téléphone pendant que vous écrivez.',
                  'تُحفظ نصوصك وخياراتك وصورك على هذا الهاتف أثناء الكتابة.',
                  'Your texts, options and photos are kept on this phone while you write.',
                )}
          </Text>
          <Button
            label={words('Recommencer à zéro', 'البدء من جديد', 'Start over')}
            variant="secondary"
            onPress={restart}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 88, height: 88, borderRadius: 10, backgroundColor: colors.soft },
  photoActions: { flex: 1, gap: 8 },
});
