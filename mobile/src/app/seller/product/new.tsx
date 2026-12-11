import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Photo } from '@/components/photo';
import { Text } from '@/components/text';

import { PlacePicker, type Place } from '@/components/place-picker';
import {
  Button,
  Checkbox,
  Field,
  LoadState,
  Notice,
  Screen,
  Segmented,
  text,
} from '@/components/ui';
import { optionsValid, splitOptions } from '@/lib/collections';
import { errorCode } from '@/lib/api';
import { localized } from '@/lib/format';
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

const multiline = { minHeight: 110, textAlignVertical: 'top' as const, paddingTop: 12 };

/** French and Arabic descriptions: 80 characters or more (same rule as the API). */
const DESCRIPTION_MIN = 80;
/** Brand written for handmade or unbranded items. */
const NO_BRAND = 'Sans marque';

/** A new product for the shared catalogue, in French and Arabic, reviewed by the team. */
export default function NewProductScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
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
  // Options (sizes, colours, styles): each one is priced and stocked separately by sellers.
  const [optionKind, setOptionKind] = useState<'none' | 'size' | 'color' | 'style'>('none');
  const [optionText, setOptionText] = useState('');
  const labels = splitOptions(optionText);
  const optionsOk = optionKind === 'none' || optionsValid(labels);
  // 1 or 2 photos go with the proposal (staff cannot approve a new product without one).
  const [photos, setPhotos] = useState<string[]>([]);
  const [denied, setDenied] = useState(false);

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
          categoryId: category.id,
          title: {
            fr: form.titleFr.trim(),
            ar: form.titleAr.trim(),
            ...(english.title.trim() ? { en: english.title.trim() } : {}),
          },
          description: {
            fr: form.descFr.trim(),
            ar: form.descAr.trim(),
            ...(english.description.trim() ? { en: english.description.trim() } : {}),
          },
          // Only what the seller filled in is sent; empty characteristics stay unpublished.
          specs: SPEC_KEYS.flatMap((key) => {
            const value = specs[key]?.trim();
            return value ? [{ key, value }] : [];
          }),
          ...(optionKind === 'none' ? {} : { variants: { kind: optionKind, labels } }),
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
  // Brand and model are required; descriptions need 80 characters (owner, 2026-12-11).
  const complete =
    category &&
    optionsOk &&
    photos.length > 0 &&
    Object.values(form).every((value) => value.trim().length > 0) &&
    form.descFr.trim().length >= DESCRIPTION_MIN &&
    form.descAr.trim().length >= DESCRIPTION_MIN &&
    Boolean(specs.brand?.trim()) &&
    Boolean(specs.model?.trim());
  return (
    <Screen>
      <Text style={text.muted}>{t.catalog.reviewNote}</Text>
      <LoadState
        loading={categories.loading && !categories.data}
        error={categories.data ? undefined : categories.error}
        onRetry={() => void categories.reload()}
      />
      <PlacePicker
        label={t.catalog.category}
        value={category}
        places={(categories.data?.items ?? []).map((item) => ({
          id: item.id,
          label: localized(item.title, locale),
        }))}
        onChange={setCategory}
      />
      <Field
        label={t.catalog.titleFr}
        value={form.titleFr}
        onChangeText={set('titleFr')}
        maxLength={500}
      />
      <Field
        label={t.catalog.titleAr}
        value={form.titleAr}
        onChangeText={set('titleAr')}
        maxLength={500}
      />
      <Text style={text.heading}>
        {words('Marque et modèle', 'العلامة والطراز', 'Brand and model')}
      </Text>
      <Text style={text.muted}>
        {words(
          'Obligatoires : les clients cherchent par marque et modèle.',
          'إلزاميان: يبحث الزبائن بالعلامة والطراز.',
          'Required: customers search by brand and model.',
        )}
      </Text>
      <Checkbox
        checked={noBrand}
        label={words('Sans marque / fait main', 'بدون علامة / صنع يدوي', 'No brand / handmade')}
        onToggle={() => setSpecs((current) => ({ ...current, brand: noBrand ? '' : NO_BRAND }))}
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
        label={t.catalog.descFr}
        value={form.descFr}
        onChangeText={set('descFr')}
        hint={count(form.descFr)}
        multiline
        maxLength={8000}
        style={multiline}
      />
      <Field
        label={t.catalog.descAr}
        value={form.descAr}
        onChangeText={set('descAr')}
        hint={count(form.descAr)}
        multiline
        maxLength={8000}
        style={multiline}
      />
      <Field
        label={t.catalog.descEn}
        value={english.description}
        onChangeText={(description) => setEnglish((current) => ({ ...current, description }))}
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
      <Text style={text.heading}>{t.variants.kind}</Text>
      <Segmented<'none' | 'size' | 'color' | 'style'>
        options={[
          ['none', t.variants.none],
          ['size', t.variants.size],
          ['color', t.variants.color],
          ['style', t.variants.style],
        ]}
        value={optionKind}
        onChange={setOptionKind}
      />
      {optionKind === 'none' ? null : (
        <Field
          label={t.variants.labels}
          hint={t.variants.labelsHint}
          value={optionText}
          onChangeText={setOptionText}
          autoCorrect={false}
          maxLength={1300}
          error={optionText.trim() !== '' && !optionsOk}
        />
      )}
      <Text style={text.heading}>{t.catalog.proposalPhotos}</Text>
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
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={t.catalog.submit}
        busy={busy}
        disabled={!complete}
        onPress={() => void submit()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 88, height: 88, borderRadius: 10, backgroundColor: colors.soft },
  photoActions: { flex: 1, gap: 8 },
});
