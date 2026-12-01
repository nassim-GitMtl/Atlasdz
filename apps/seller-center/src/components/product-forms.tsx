'use client';
import { useActionState } from 'react';
import { submitProductAction, reviewProductAction } from '@/app/product-actions';
import { copy, type Locale, localized } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { emptyProductValues, specField } from '@/lib/product-input';
import {
  PRODUCT_SPEC_KEYS,
  PRODUCT_SPEC_LABELS,
  VARIANT_KIND_LABELS,
  VARIANT_KINDS,
  type ProductSubmission,
} from '@atlas/contracts';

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
  const values = state.values ?? {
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
  return (
    <form action={action} className="offer-form product-form">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="requestId" value={values.requestId} />
      <input type="hidden" name="revisionOfSubmissionId" value={values.revisionOfSubmissionId} />
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'conflict' ? t.conflict : common[state.error]}
        </p>
      )}
      {!revision && (
        <fieldset>
          <legend>{t.photo}</legend>
          <div className="field">
            <label htmlFor="photo1">{t.photoMain}</label>
            <input
              id="photo1"
              name="photo1"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="photo2">{t.photoSecond}</label>
            <input id="photo2" name="photo2" type="file" accept="image/jpeg,image/png,image/webp" />
          </div>
        </fieldset>
      )}
      {revision && <p className="notice">{t.revisionBody}</p>}
      <div className="field">
        <label htmlFor="categoryId">{t.category}</label>
        <select id="categoryId" name="categoryId" defaultValue={values.categoryId} required>
          <option value="">{t.choose}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {localized(c.title, locale)}
            </option>
          ))}
        </select>
      </div>
      {(
        [
          'titleFr',
          'titleAr',
          'titleEn',
          'descriptionFr',
          'descriptionAr',
          'descriptionEn',
        ] as const
      ).map((key) => {
        const language = key.endsWith('Ar') ? 'ar' : key.endsWith('En') ? 'en' : 'fr';
        // French and Arabic are required; English is optional (English pages fall back to French).
        const required = language !== 'en';
        return (
          <div className="field" key={key}>
            <label htmlFor={key}>{t[key]}</label>
            {key.startsWith('title') ? (
              <input
                id={key}
                name={key}
                lang={language}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                required={required}
                maxLength={500}
                defaultValue={values[key]}
              />
            ) : (
              <textarea
                id={key}
                name={key}
                lang={language}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                required={required}
                maxLength={8000}
                rows={5}
                defaultValue={values[key]}
              />
            )}
          </div>
        );
      })}
      <fieldset className="spec-fields">
        <legend>{t.specsTitle}</legend>
        <p className="muted">{t.specsNote}</p>
        {PRODUCT_SPEC_KEYS.map((key) => (
          <div className="field" key={key}>
            <label htmlFor={specField(key)}>{PRODUCT_SPEC_LABELS[key][locale]}</label>
            <input
              id={specField(key)}
              name={specField(key)}
              maxLength={120}
              defaultValue={values[specField(key)]}
            />
          </div>
        ))}
      </fieldset>
      <fieldset className="spec-fields">
        <legend>{t.optionsTitle}</legend>
        <p className="muted">{t.optionsNote}</p>
        <div className="field">
          <label htmlFor="variantKind">{t.optionKind}</label>
          <select id="variantKind" name="variantKind" defaultValue={values.variantKind}>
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
            id="variantLabels"
            name="variantLabels"
            maxLength={1300}
            aria-describedby="variantLabels-hint"
            defaultValue={values.variantLabels}
          />
          <p className="muted" id="variantLabels-hint">
            {t.optionLabelsHint} {revision?.variants ? t.optionsKept : ''}
          </p>
        </div>
      </fieldset>
      {categories.length === 0 && <p role="status">{t.noCategories}</p>}
      <button className="button" disabled={pending || categories.length === 0}>
        {pending ? common.submitting : t.submit}
      </button>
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
