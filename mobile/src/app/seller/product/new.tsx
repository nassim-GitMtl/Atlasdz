import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from '@/components/text';

import { PlacePicker, type Place } from '@/components/place-picker';
import { Button, Field, LoadState, Notice, Screen, Segmented, text } from '@/components/ui';
import { optionsValid, splitOptions } from '@/lib/collections';
import { errorCode } from '@/lib/api';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { CatalogCategory, ProductSpecKey, ProductSubmission } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { newRequestId } from '@/lib/uuid';
import { SPEC_KEYS } from '@/lib/specs';

const multiline = { minHeight: 110, textAlignVertical: 'top' as const, paddingTop: 12 };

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
      router.replace(`/seller/product/${created.id}`);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  const complete =
    category && optionsOk && Object.values(form).every((value) => value.trim().length > 0);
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
        multiline
        maxLength={8000}
        style={multiline}
      />
      <Field
        label={t.catalog.descAr}
        value={form.descAr}
        onChangeText={set('descAr')}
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
      {SPEC_KEYS.map((key) => (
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
