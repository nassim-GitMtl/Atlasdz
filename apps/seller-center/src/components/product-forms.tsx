'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { submitProductAction, reviewProductAction } from '@/app/product-actions';
import { copy, lang, type Locale, localized } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { emptyProductValues, specField } from '@/lib/product-input';
import {
  PRODUCT_SPEC_KEYS,
  PRODUCT_SPEC_LABELS,
  VARIANT_KIND_LABELS,
  VARIANT_KINDS,
  type ProductSubmission,
} from '@atlas/contracts';

type StepKey = 'photos' | 'names' | 'description' | 'details' | 'review';
const STEP_LABELS: Readonly<Record<StepKey, Readonly<Record<Locale, string>>>> = {
  photos: { fr: 'Photos', ar: 'الصور', en: 'Photos' },
  names: { fr: 'Catégorie et nom', ar: 'الفئة والاسم', en: 'Category and name' },
  description: { fr: 'Description', ar: 'الوصف', en: 'Description' },
  details: { fr: 'Tailles et détails', ar: 'المقاسات والتفاصيل', en: 'Sizes and details' },
  review: { fr: 'Vérifier et envoyer', ar: 'المراجعة والإرسال', en: 'Check and send' },
};
const TEXT_FIELDS = [
  'categoryId',
  'titleFr',
  'titleAr',
  'titleEn',
  'descriptionFr',
  'descriptionAr',
  'descriptionEn',
  'variantKind',
  'variantLabels',
  ...PRODUCT_SPEC_KEYS.map(specField),
] as const;
type Fields = Readonly<Record<string, string>>;

/**
 * Proposing a product in five short steps (approved canvas A1g2GQbpfaTNDd4M1LYtke): photos,
 * category and name, description, sizes and details, then a check before sending. One form:
 * the steps only show part of it, each is checked before moving on, and the shop preview
 * follows what the seller types. The texts (never the photos) are kept as a draft on this
 * device until the proposal is sent. A revision has no photo step.
 */
export function ProductForm({
  locale,
  requestId,
  categories,
  revision,
}: {
  readonly locale: Locale;
  readonly requestId: string;
  readonly categories: readonly ProductSubmission['category'][];
  readonly revision?: ProductSubmission;
}) {
  const [state, action, pending] = useActionState(submitProductAction, {});
  const t = productsCopy[locale];
  const common = copy[locale];
  const initial = state.values ?? {
    ...emptyProductValues,
    requestId,
    ...(revision
      ? {
          revisionOfSubmissionId: revision.id,
          categoryId: revision.category.id,
          titleFr: revision.title.fr,
          titleAr: revision.title.ar,
          descriptionFr: revision.description.fr,
          descriptionAr: revision.description.ar,
          titleEn: revision.title.en ?? '',
          descriptionEn: revision.description.en ?? '',
          ...Object.fromEntries(
            (revision.specs ?? []).map((spec) => [specField(spec.key), spec.value]),
          ),
          variantKind: revision.variants?.kind ?? '',
          variantLabels: revision.variants?.labels.join(', ') ?? '',
        }
      : {}),
  };
  const steps: readonly StepKey[] = revision
    ? ['names', 'description', 'details', 'review']
    : ['photos', 'names', 'description', 'details', 'review'];
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<Fields>(() =>
    Object.fromEntries(TEXT_FIELDS.map((key) => [key, String(initial[key] ?? '')])),
  );
  const [photos, setPhotos] = useState<readonly (string | null)[]>([null, null]);
  const [hasDraft, setHasDraft] = useState(false);
  const sections = useRef<Partial<Record<StepKey, HTMLElement | null>>>({});
  const draftKey = `atlas.product-draft${revision ? `.${revision.id}` : ''}`;
  // A draft left on this device comes back (after the first render, so the page hydrates).
  useEffect(() => {
    if (state.values) return;
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as Fields | null;
      if (saved && typeof saved === 'object') {
        setFields((now) => ({
          ...now,
          ...Object.fromEntries(
            TEXT_FIELDS.filter((key) => typeof saved[key] === 'string').map((key) => [
              key,
              String(saved[key]),
            ]),
          ),
        }));
        setHasDraft(true);
      }
    } catch {
      // No storage (private window): the form still works, without a draft.
    }
  }, [draftKey, state.values]);
  // A refused proposal comes back on the last step with its message.
  useEffect(() => {
    if (state.error) setStep(steps.length - 1);
  }, [state, steps.length]);
  const set = (key: string, value: string) => {
    setFields((now) => {
      const next = { ...now, [key]: value };
      try {
        localStorage.setItem(draftKey, JSON.stringify(next));
        setHasDraft(true);
      } catch {
        // Storage refused: nothing to keep.
      }
      return next;
    });
  };
  const restart = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // Nothing stored.
    }
    setFields(Object.fromEntries(TEXT_FIELDS.map((key) => [key, String(initial[key] ?? '')])));
    setHasDraft(false);
    setStep(0);
  };
  /** The first field of a step that is not filled in correctly, shown to the seller. */
  const invalidIn = (key: StepKey) =>
    [
      ...(sections.current[key]?.querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >('input, select, textarea') ?? []),
    ].find((control) => !control.checkValidity());
  const go = (index: number) => {
    setStep(index);
    sections.current[steps[index] ?? 'review']?.closest('form')?.scrollIntoView({
      block: 'start',
    });
  };
  const next = () => {
    const invalid = invalidIn(steps[step] ?? 'review');
    if (invalid) invalid.reportValidity();
    else go(step + 1);
  };
  const preview = (key: 'title' | 'description') => {
    const suffix = locale === 'ar' ? 'Ar' : locale === 'en' ? 'En' : 'Fr';
    return fields[`${key}${suffix}`] || fields[`${key}Fr`] || '';
  };
  const category = categories.find((c) => c.id === fields['categoryId']);
  const photoUrl = photos[0] ?? revision?.imageUrl ?? revision?.proposalPhotos?.[0]?.url ?? null;
  const labels = (fields['variantLabels'] ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
  const field = (key: (typeof TEXT_FIELDS)[number]) => ({
    id: key,
    name: key,
    value: fields[key] ?? '',
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
    ) => set(key, event.target.value),
  });
  const text = (
    key: 'titleFr' | 'titleAr' | 'titleEn' | 'descriptionFr' | 'descriptionAr' | 'descriptionEn',
  ) => {
    const language = key.endsWith('Ar') ? 'ar' : key.endsWith('En') ? 'en' : 'fr';
    // French and Arabic are required; English is optional (English pages fall back to French).
    const props = {
      ...field(key),
      lang: language,
      dir: language === 'ar' ? 'rtl' : 'ltr',
      required: language !== 'en',
    } as const;
    return (
      <div className="field" key={key}>
        <label htmlFor={key}>{t[key]}</label>
        {key.startsWith('title') ? (
          <input {...props} maxLength={500} />
        ) : (
          <textarea {...props} maxLength={8000} rows={6} />
        )}
      </div>
    );
  };
  const current = steps[step] ?? 'review';
  return (
    <form
      action={action}
      className="offer-form product-form product-wizard"
      noValidate
      onSubmit={(event) => {
        // Every step is checked again; the first one with a missing field is shown.
        const index = steps.findIndex((key) => invalidIn(key));
        if (index !== -1) {
          event.preventDefault();
          setStep(index);
          window.setTimeout(() => invalidIn(steps[index] ?? 'review')?.reportValidity(), 0);
          return;
        }
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // Nothing stored.
        }
      }}
    >
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="requestId" value={initial.requestId} />
      <input type="hidden" name="revisionOfSubmissionId" value={initial.revisionOfSubmissionId} />
      <ol className="wizard-steps">
        {steps.map((key, index) => (
          <li key={key} className={index < step ? 'is-done' : index === step ? 'is-now' : ''}>
            <button
              type="button"
              onClick={() => index < step && go(index)}
              disabled={index >= step}
              aria-current={index === step ? 'step' : undefined}
            >
              <span aria-hidden="true">{index < step ? '✓' : index + 1}</span>
              {STEP_LABELS[key][locale]}
            </button>
          </li>
        ))}
      </ol>
      <div className="wizard-body">
        <div className="wizard-main">
          {state.error && (
            <p className="notice error" role="alert">
              {state.error === 'conflict' ? t.conflict : common[state.error]}
            </p>
          )}
          {revision && <p className="notice">{t.revisionBody}</p>}
          {!revision && (
            <section
              ref={(el) => {
                sections.current.photos = el;
              }}
              hidden={current !== 'photos'}
              aria-labelledby="step-photos"
            >
              <h2 id="step-photos">{STEP_LABELS.photos[locale]}</h2>
              <p className="muted">{t.photo}</p>
              {(['photo1', 'photo2'] as const).map((name, index) => (
                <div className="field" key={name}>
                  <label htmlFor={name}>{index === 0 ? t.photoMain : t.photoSecond}</label>
                  <input
                    id={name}
                    name={name}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required={index === 0}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      setPhotos((now) =>
                        now.map((url, i) => {
                          if (i !== index) return url;
                          if (url) URL.revokeObjectURL(url);
                          return file ? URL.createObjectURL(file) : null;
                        }),
                      );
                    }}
                  />
                </div>
              ))}
            </section>
          )}
          <section
            ref={(el) => {
              sections.current.names = el;
            }}
            hidden={current !== 'names'}
            aria-labelledby="step-names"
          >
            <h2 id="step-names">{STEP_LABELS.names[locale]}</h2>
            <p className="muted">
              {lang(
                locale,
                'Le nom en arabe s’affiche aux clients qui lisent en arabe. L’anglais est facultatif.',
                'يظهر الاسم بالعربية للزبائن الذين يقرؤون بالعربية. الإنجليزية اختيارية.',
                'The Arabic name is shown to customers reading in Arabic. English is optional.',
              )}
            </p>
            <div className="field">
              <label htmlFor="categoryId">{t.category}</label>
              <select {...field('categoryId')} required>
                <option value="">{t.choose}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {localized(c.title, locale)}
                  </option>
                ))}
              </select>
            </div>
            {text('titleFr')}
            {text('titleAr')}
            {text('titleEn')}
          </section>
          <section
            ref={(el) => {
              sections.current.description = el;
            }}
            hidden={current !== 'description'}
            aria-labelledby="step-description"
          >
            <h2 id="step-description">{STEP_LABELS.description[locale]}</h2>
            {text('descriptionFr')}
            {text('descriptionAr')}
            {text('descriptionEn')}
          </section>
          <section
            ref={(el) => {
              sections.current.details = el;
            }}
            hidden={current !== 'details'}
            aria-labelledby="step-details"
          >
            <h2 id="step-details">{STEP_LABELS.details[locale]}</h2>
            <fieldset className="spec-fields">
              <legend>{t.optionsTitle}</legend>
              <p className="muted">{t.optionsNote}</p>
              <div className="field">
                <label htmlFor="variantKind">{t.optionKind}</label>
                <select {...field('variantKind')}>
                  <option value="">{t.optionNone}</option>
                  {VARIANT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {VARIANT_KIND_LABELS[kind][locale]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="variantLabels">{t.optionLabels}</label>
                <input
                  {...field('variantLabels')}
                  maxLength={1300}
                  aria-describedby="variantLabels-hint"
                />
                <p className="muted" id="variantLabels-hint">
                  {t.optionLabelsHint} {revision?.variants ? t.optionsKept : ''}
                </p>
              </div>
            </fieldset>
            <fieldset className="spec-fields">
              <legend>{t.specsTitle}</legend>
              <p className="muted">{t.specsNote}</p>
              {PRODUCT_SPEC_KEYS.map((key) => (
                <div className="field" key={key}>
                  <label htmlFor={specField(key)}>{PRODUCT_SPEC_LABELS[key][locale]}</label>
                  <input {...field(specField(key))} maxLength={120} />
                </div>
              ))}
            </fieldset>
          </section>
          <section
            ref={(el) => {
              sections.current.review = el;
            }}
            hidden={current !== 'review'}
            aria-labelledby="step-review"
          >
            <h2 id="step-review">{STEP_LABELS.review[locale]}</h2>
            <dl className="kv-list wizard-summary">
              {!revision && (
                <>
                  <dt>{STEP_LABELS.photos[locale]}</dt>
                  <dd>{photos.filter(Boolean).length}</dd>
                </>
              )}
              <dt>{t.category}</dt>
              <dd>{category ? localized(category.title, locale) : '—'}</dd>
              <dt>{t.titleFr}</dt>
              <dd>{fields['titleFr'] || '—'}</dd>
              <dt>{t.titleAr}</dt>
              <dd lang="ar" dir="rtl">
                {fields['titleAr'] || '—'}
              </dd>
              <dt>{t.optionsTitle}</dt>
              <dd>{labels.length ? labels.join(', ') : '—'}</dd>
            </dl>
            <p className="muted">
              {lang(
                locale,
                'Après l’envoi, l’équipe vérifie la fiche. Vous recevez une notification, puis « Ajouter une offre » fixe le prix et le stock.',
                'بعد الإرسال، يراجع الفريق البطاقة. تصلك إشعار، ثم يحدد « إضافة عرض » السعر والمخزون.',
                'After sending, the team checks the listing. You get a notification, then “Add an offer” sets the price and stock.',
              )}
            </p>
            {categories.length === 0 && <p role="status">{t.noCategories}</p>}
          </section>
          <div className="wizard-nav">
            {step > 0 && (
              <button type="button" className="button secondary" onClick={() => go(step - 1)}>
                ← {STEP_LABELS[steps[step - 1] ?? 'names'][locale]}
              </button>
            )}
            {current === 'review' ? (
              // Its own key: React must not turn the "Continuer" button into this one during
              // the click, or the browser would send the form at once.
              <button
                key="send"
                type="submit"
                className="button"
                disabled={pending || categories.length === 0}
              >
                {pending ? common.submitting : t.submit}
              </button>
            ) : (
              <button key="next" type="button" className="button" onClick={next}>
                {lang(locale, 'Continuer', 'متابعة', 'Continue')} :{' '}
                {STEP_LABELS[steps[step + 1] ?? 'review'][locale]} →
              </button>
            )}
          </div>
          <p className="muted wizard-draft">
            {hasDraft
              ? lang(
                  locale,
                  'Brouillon gardé sur cet appareil : vous pouvez reprendre plus tard (les photos sont à choisir à nouveau).',
                  'المسودة محفوظة على هذا الجهاز: يمكنك المتابعة لاحقًا (اختر الصور من جديد).',
                  'Draft kept on this device: you can come back later (photos must be chosen again).',
                )
              : lang(
                  locale,
                  'Vos textes sont gardés sur cet appareil pendant que vous écrivez.',
                  'تُحفظ نصوصك على هذا الجهاز أثناء الكتابة.',
                  'Your texts are kept on this device while you write.',
                )}{' '}
            {hasDraft && (
              <button type="button" className="link-button" onClick={restart}>
                {lang(locale, 'Recommencer', 'البدء من جديد', 'Start over')}
              </button>
            )}
          </p>
        </div>
        <aside
          className="wizard-preview"
          aria-label={lang(locale, 'Aperçu dans la boutique', 'معاينة في المتجر', 'Shop preview')}
        >
          <h2>{lang(locale, 'Aperçu dans la boutique', 'معاينة في المتجر', 'Shop preview')}</h2>
          <div className="wizard-preview__photo">
            {photoUrl ? (
              // A local preview (blob:) or the product's current photo.
              <img src={photoUrl} alt="" />
            ) : (
              <span aria-hidden="true">
                {lang(locale, 'Photo principale', 'الصورة الرئيسية', 'Main photo')}
              </span>
            )}
          </div>
          <strong dir="auto">
            {preview('title') || lang(locale, 'Nom du produit', 'اسم المنتج', 'Product name')}
          </strong>
          {category && <small>{localized(category.title, locale)}</small>}
          {preview('description') && (
            <p dir="auto">
              {preview('description').slice(0, 160)}
              {preview('description').length > 160 ? '…' : ''}
            </p>
          )}
          {labels.length > 0 && (
            <p className="wizard-preview__chips">
              {labels.slice(0, 8).map((label) => (
                <span key={label} className="chip">
                  {label}
                </span>
              ))}
            </p>
          )}
          <small>
            {lang(
              locale,
              'Le prix et le stock se fixent après validation.',
              'يُحدَّد السعر والمخزون بعد الموافقة.',
              'Price and stock are set after approval.',
            )}
          </small>
        </aside>
      </div>
    </form>
  );
}
export function ProductReviewForm({
  locale,
  submission,
  decision,
}: {
  readonly locale: Locale;
  readonly submission: ProductSubmission;
  readonly decision: 'APPROVED' | 'REJECTED';
}) {
  const [state, action, pending] = useActionState(reviewProductAction, {});
  const t = productsCopy[locale];
  // A new product needs a photo from its proposal (the API refuses it too).
  const missingPhoto =
    submission.revisionOfSubmissionId === null && (submission.proposalPhotos?.length ?? 0) === 0;
  return (
    <form action={action} className="offer-form product-form">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="id" value={submission.id} />
      <input type="hidden" name="version" value={submission.rowVersion} />
      <input type="hidden" name="decision" value={decision} />
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'conflict' ? t.conflict : copy[locale][state.error]}
        </p>
      )}
      {decision === 'REJECTED' && (
        <div className="field">
          <label htmlFor={`reason-${submission.id}`}>{t.reason}</label>
          <textarea
            id={`reason-${submission.id}`}
            name="reason"
            maxLength={1000}
            required
            defaultValue={state.reason ?? ''}
          />
        </div>
      )}
      <button
        className={decision === 'APPROVED' ? 'button' : 'button secondary'}
        disabled={pending || (decision === 'APPROVED' && missingPhoto)}
      >
        {pending ? copy[locale].submitting : decision === 'APPROVED' ? t.approved : t.rejected}
      </button>
    </form>
  );
}
