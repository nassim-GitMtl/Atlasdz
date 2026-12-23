'use client';
import { keepFields } from '@/lib/keep-fields';
import { useActionState, useEffect, useRef, useState } from 'react';
import { submitProductAction, reviewProductAction } from '@/app/product-actions';
import { copy, lang, type Locale, localized } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { emptyProductValues, specField } from '@/lib/product-input';
import { VariantPicker } from './variant-picker';
import { clearPhotoDraft, loadPhotoDraft, putFile, savePhotoDraft } from '@/lib/photo-draft';
import {
  MAX_VARIANTS,
  NO_BRAND,
  PRODUCT_DESCRIPTION_MIN,
  PRODUCT_SPEC_KEYS,
  PRODUCT_SPEC_LABELS,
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
  'helpRequested',
  'optionOffers',
  'price',
  'quantity',
  'handlingDays',
  ...PRODUCT_SPEC_KEYS.map(specField),
] as const;
type Fields = Readonly<Record<string, string>>;
interface Issue {
  readonly id: string;
  readonly label: string;
  readonly message: string;
}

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
  copyOf,
  singlePage = false,
}: {
  readonly locale: Locale;
  readonly requestId: string;
  readonly categories: readonly ProductSubmission['category'][];
  readonly revision?: ProductSubmission;
  /** « Dupliquer » (owner, 2026-12-11): a new product starting from this one (new photos). */
  readonly copyOf?: ProductSubmission;
  readonly singlePage?: boolean;
}) {
  const [state, action, pending] = useActionState(submitProductAction, {});
  const t = productsCopy[locale];
  const common = copy[locale];
  const source = revision ?? copyOf;
  const copySuffix = lang(locale, ' (copie)', ' (نسخة)', ' (copy)');
  const initial = state.values ?? {
    ...emptyProductValues,
    requestId,
    ...(source
      ? {
          revisionOfSubmissionId: revision ? revision.id : '',
          categoryId: source.category.id,
          // A copy is a new product: its name is marked so the seller changes it.
          titleFr: revision ? source.title.fr : `${source.title.fr}${copySuffix}`,
          titleAr: revision ? source.title.ar : `${source.title.ar}${copySuffix}`,
          descriptionFr: source.description.fr,
          descriptionAr: source.description.ar,
          titleEn: source.title.en ?? '',
          descriptionEn: source.description.en ?? '',
          ...Object.fromEntries(
            (source.specs ?? []).map((spec) => [specField(spec.key), spec.value]),
          ),
          variantKind: source.variants?.kind ?? '',
          variantLabels: source.variants?.labels.join(', ') ?? '',
        }
      : {}),
  };
  const steps: readonly StepKey[] = revision
    ? ['names', 'description', 'details', 'review']
    : ['photos', 'names', 'description', 'details', 'review'];
  const [step, setStep] = useState(0);
  // Name and description in one language at a time (owner, 2026-12-20).
  const [langTab, setLangTab] = useState<'Fr' | 'Ar' | 'En'>(locale === 'ar' ? 'Ar' : 'Fr');
  /** A name or description field lives in its language's tab: show that tab first. */
  const showTabOf = (id: string) => {
    const match = /^(?:title|description)(Fr|Ar|En)$/.exec(id);
    if (match) setLangTab(match[1] as 'Fr' | 'Ar' | 'En');
  };
  const [fields, setFields] = useState<Fields>(() =>
    Object.fromEntries(TEXT_FIELDS.map((key) => [key, String(initial[key] ?? '')])),
  );
  const [photos, setPhotos] = useState<readonly (string | null)[]>([null, null]);
  const [photoNames, setPhotoNames] = useState<readonly string[]>(['', '']);
  const [hasDraft, setHasDraft] = useState(false);
  const sections = useRef<Partial<Record<StepKey, HTMLElement | null>>>({});
  // What is missing or wrong, listed at the top and under each field (owner, 2026-12-11).
  const [issues, setIssues] = useState<readonly Issue[]>([]);
  const [tried, setTried] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // The chosen photos: kept on this device and put back after a refused save.
  const photoInputs = useRef<(HTMLInputElement | null)[]>([]);
  const lastFiles = useRef<(File | null)[]>([]);
  const currentFiles = () => [0, 1].map((index) => photoInputs.current[index]?.files?.[0] ?? null);
  const showFiles = (files: readonly (File | null)[]) => {
    setPhotos((now) => {
      now.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      return [0, 1].map((index) => {
        const file = files[index];
        return file ? URL.createObjectURL(file) : null;
      });
    });
    setPhotoNames([0, 1].map((index) => files[index]?.name ?? ''));
  };
  const draftKey = `atlas.product-draft${revision ? `.${revision.id}` : copyOf ? `.copy.${copyOf.id}` : ''}`;
  // Photos kept on this device come back with the text draft.
  useEffect(() => {
    if (revision) return;
    let alive = true;
    void loadPhotoDraft(draftKey).then((files) => {
      if (!alive || !files.some(Boolean)) return;
      files.slice(0, 2).forEach((file, index) => putFile(photoInputs.current[index] ?? null, file));
      lastFiles.current = files;
      showFiles(files);
      setHasDraft(true);
    });
    return () => {
      alive = false;
    };
  }, [draftKey, revision]);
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
    if (state.error) {
      setStep(steps.length - 1);
      // React resets native file controls after the action: put the chosen photos back, and
      // restore text drafts, so a failed save never discards the seller's work.
      const kept = lastFiles.current;
      kept.forEach((file, index) => putFile(photoInputs.current[index] ?? null, file));
      showFiles(kept);
      void savePhotoDraft(draftKey, kept);
      if (state.values) {
        try {
          localStorage.setItem(draftKey, JSON.stringify(state.values));
          setHasDraft(true);
        } catch {
          /* Storage may be unavailable; entered text is still kept in the form. */
        }
      }
    }
  }, [state, steps.length, draftKey]);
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
    void clearPhotoDraft(draftKey);
    photoInputs.current.forEach((input) => putFile(input, null));
    lastFiles.current = [];
    showFiles([]);
    setIssues([]);
    setTried(false);
  };
  /** Every field still missing or wrong, in page order, plus the options' count. */
  const collectIssues = (form: HTMLFormElement): Issue[] => {
    const required = lang(locale, 'à remplir', 'مطلوب', 'required');
    const found: Issue[] = [];
    for (const element of Array.from(form.elements)) {
      if (
        !(
          element instanceof HTMLInputElement ||
          element instanceof HTMLSelectElement ||
          element instanceof HTMLTextAreaElement
        ) ||
        !element.id ||
        !element.willValidate ||
        element.checkValidity()
      )
        continue;
      const label =
        form.querySelector(`label[for="${element.id}"]`)?.textContent?.trim() || element.name;
      found.push({
        id: element.id,
        label,
        message: element.validity.valueMissing ? required : element.validationMessage,
      });
    }
    const value = (name: string) =>
      (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '';
    const count = value('variantLabels')
      .split(',')
      .map((label) => label.trim())
      .filter(Boolean).length;
    if (value('variantKind') && (count < 2 || count > MAX_VARIANTS))
      found.push({
        id: 'variant-options',
        label: t.optionsTitle,
        message:
          count < 2
            ? lang(locale, 'au moins 2 options', 'خياران على الأقل', 'at least 2 options')
            : lang(
                locale,
                `${MAX_VARIANTS} options au plus`,
                `${MAX_VARIANTS} خيارًا كحد أقصى`,
                `${MAX_VARIANTS} options at most`,
              ),
      });
    return found;
  };
  /** Brings the seller to a field: opens its section, scrolls to it and focuses it. */
  const goTo = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    showTabOf(id);
    target.closest('details')?.setAttribute('open', '');
    const index = steps.findIndex((key) => sections.current[key]?.contains(target));
    if (!singlePage && index !== -1) setStep(index);
    window.setTimeout(() => {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target.focus({ preventScroll: true });
    }, 0);
  };
  const errorFor = (id: string) => {
    const issue = tried ? issues.find((item) => item.id === id) : undefined;
    return issue ? (
      <p className="field-error" id={`${id}-error`}>
        {issue.message}
      </p>
    ) : null;
  };
  /** « Enregistrer le brouillon »: texts and photos kept on this device. */
  const saveDraft = () => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(fields));
    } catch {
      // Storage refused: the texts stay in the form.
    }
    const files = currentFiles();
    lastFiles.current = files;
    void savePhotoDraft(draftKey, files);
    setHasDraft(true);
    setSavedAt(
      new Intl.DateTimeFormat(locale === 'ar' ? 'ar-DZ' : 'fr-DZ', {
        hour: '2-digit',
        hourCycle: 'h23',
        minute: '2-digit',
      }).format(new Date()),
    );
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
    if (!invalid) return go(step + 1);
    showTabOf(invalid.id);
    window.setTimeout(() => invalid.reportValidity(), 0);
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
  // The seller writes in their screen's language (Arabic or French); the others are optional.
  const main = locale === 'ar' ? 'Ar' : 'Fr';
  const help = fields['helpRequested'] === 'yes';
  const LANGS = [
    ['Fr', 'Français', 'fr'],
    ['Ar', 'العربية', 'ar'],
    ['En', 'English', 'en'],
  ] as const;
  const langTabs = (
    <div className="lang-tabs" role="tablist">
      {LANGS.map(([code, name, tag]) => (
        <button
          key={code}
          type="button"
          role="tab"
          lang={tag}
          aria-selected={langTab === code}
          className={langTab === code ? 'is-selected' : ''}
          onClick={() => setLangTab(code)}
        >
          {name}
          {(fields[`title${code}`] || fields[`description${code}`]) && (
            <span
              className="lang-tabs__dot"
              aria-label={lang(locale, 'rempli', 'مملوء', 'filled')}
            />
          )}
        </button>
      ))}
    </div>
  );
  const oneLanguage = (
    <p className="muted">
      {lang(
        locale,
        'Une seule langue suffit : l’équipe Atlas DZ ajoute l’autre avant la validation.',
        'لغة واحدة تكفي: يضيف فريق Atlas DZ الأخرى قبل الموافقة.',
        'One language is enough: the Atlas DZ team adds the other before approval.',
      )}
    </p>
  );
  const inTabs = (kind: 'title' | 'description') =>
    LANGS.map(([code]) => (
      <div key={code} className="lang-panel" role="tabpanel" hidden={langTab !== code}>
        {text(`${kind}${code}`)}
      </div>
    ));
  /** Each option's own price and stock (owner, 2026-12-11), the main ones by default. */
  const optionRows = (): Record<string, { price: string; quantity: string }> => {
    try {
      const rows = JSON.parse(fields['optionOffers'] || '[]') as {
        label: string;
        price: string;
        quantity: string;
      }[];
      return Object.fromEntries(rows.map((row) => [row.label, row]));
    } catch {
      return {};
    }
  };
  const optionRow = (label: string) => {
    const row = optionRows()[label];
    return {
      price: row?.price ?? fields['price'] ?? '',
      quantity: row?.quantity ?? fields['quantity'] ?? '',
    };
  };
  const setOptionRow = (label: string, change: { price?: string; quantity?: string }) => {
    const rows = labels.map((each) => ({ label: each, ...optionRow(each) }));
    set(
      'optionOffers',
      JSON.stringify(rows.map((row) => (row.label === label ? { ...row, ...change } : row))),
    );
  };
  const text = (
    key: 'titleFr' | 'titleAr' | 'titleEn' | 'descriptionFr' | 'descriptionAr' | 'descriptionEn',
  ) => {
    const language = key.endsWith('Ar') ? 'ar' : key.endsWith('En') ? 'en' : 'fr';
    // One language is enough; its description needs 40 characters unless « Aidez-moi ».
    const isMain = key === `title${main}` || key === `description${main}`;
    const counted = key === `description${main}` && !help;
    const length = (fields[key] ?? '').trim().length;
    const short = counted && length < PRODUCT_DESCRIPTION_MIN;
    // French and Arabic are required; English is optional (English pages fall back to French).
    const props = {
      ...field(key),
      lang: language,
      dir: language === 'ar' ? 'rtl' : 'ltr',
      required: isMain && (key.startsWith('title') || !help),
    } as const;
    return (
      <div className="field" key={key}>
        <label htmlFor={key}>{t[key]}</label>
        {key.startsWith('title') ? (
          <input {...props} maxLength={500} />
        ) : (
          <textarea
            {...props}
            maxLength={8000}
            rows={singlePage ? 4 : 6}
            aria-describedby={counted ? `${key}-count` : undefined}
            // Checked by the browser even for text filled in before (a change, a draft).
            ref={(el) => {
              el?.setCustomValidity(
                short
                  ? lang(
                      locale,
                      `Au moins ${PRODUCT_DESCRIPTION_MIN} caractères (${length} pour l’instant).`,
                      `${PRODUCT_DESCRIPTION_MIN} حرفًا على الأقل (${length} حاليًا).`,
                      `At least ${PRODUCT_DESCRIPTION_MIN} characters (${length} so far).`,
                    )
                  : '',
              );
            }}
          />
        )}
        {counted && (
          <p
            id={`${key}-count`}
            className={`char-count${short ? '' : ' is-ok'}`}
            aria-live="polite"
          >
            {length} / {PRODUCT_DESCRIPTION_MIN}
            {short ? '' : ' ✓'}
          </p>
        )}
        {errorFor(key)}
      </div>
    );
  };
  const current = steps[step] ?? 'review';
  return (
    <form
      action={action}
      className={`offer-form product-form product-wizard${singlePage ? ' product-editor' : ''}${tried ? ' was-validated' : ''}`}
      noValidate
      onSubmit={(event) => {
        // Nothing is sent while something is missing: the list says what, and the page goes
        // to the first one (owner, 2026-12-11).
        const found = collectIssues(event.currentTarget);
        if (found.length > 0) {
          event.preventDefault();
          setTried(true);
          setIssues(found);
          if (found[0]) goTo(found[0].id);
          return;
        }
        setIssues([]);
        lastFiles.current = currentFiles();
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // Nothing stored.
        }
        void clearPhotoDraft(draftKey);
        keepFields(action)(event);
      }}
      onChange={(event) => {
        // The list follows the corrections (after React has applied them).
        if (!tried) return;
        const form = event.currentTarget;
        window.setTimeout(() => setIssues(collectIssues(form)), 0);
      }}
    >
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="requestId" value={initial.requestId} />
      <input type="hidden" name="revisionOfSubmissionId" value={initial.revisionOfSubmissionId} />
      {singlePage && <input type="hidden" name="selling" value="yes" />}
      {!singlePage && (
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
      )}
      <div className="wizard-body">
        <div className="wizard-main">
          {state.error && (
            <p className="notice error" role="alert">
              {state.error === 'conflict' ? t.conflict : common[state.error]}
            </p>
          )}
          {tried && issues.length > 0 && (
            <div className="error-summary" role="alert">
              <strong>
                {lang(
                  locale,
                  issues.length === 1
                    ? '1 chose à corriger avant l’envoi'
                    : `${issues.length} choses à corriger avant l’envoi`,
                  `${issues.length} أمور يجب تصحيحها قبل الإرسال`,
                  issues.length === 1
                    ? '1 thing to fix before sending'
                    : `${issues.length} things to fix before sending`,
                )}
              </strong>
              <ul>
                {issues.map((issue) => (
                  <li key={issue.id}>
                    <a
                      href={`#${issue.id}`}
                      onClick={(event) => {
                        event.preventDefault();
                        goTo(issue.id);
                      }}
                    >
                      {issue.label} : {issue.message}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {revision && <p className="notice">{t.revisionBody}</p>}
          {!revision && (
            <section
              ref={(el) => {
                sections.current.photos = el;
              }}
              hidden={!singlePage && current !== 'photos'}
              aria-labelledby="step-photos"
            >
              <h2 id="step-photos">{STEP_LABELS.photos[locale]}</h2>
              <p className="muted">{t.photo}</p>
              {(['photo1', 'photo2'] as const).map((name, index) => (
                <div className="field" key={name}>
                  <label htmlFor={name}>{index === 0 ? t.photoMain : t.photoSecond}</label>
                  <div className={singlePage ? 'product-upload' : undefined}>
                    <input
                      id={name}
                      name={name}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      required={index === 0}
                      ref={(el) => {
                        photoInputs.current[index] = el;
                      }}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        // Kept on this device at once, with the text draft.
                        const files = currentFiles();
                        lastFiles.current = files;
                        void savePhotoDraft(draftKey, files);
                        setPhotoNames((now) =>
                          now.map((name, i) => (i === index ? (file?.name ?? '') : name)),
                        );
                        setPhotos((now) =>
                          now.map((url, i) => {
                            if (i !== index) return url;
                            if (url) URL.revokeObjectURL(url);
                            return file ? URL.createObjectURL(file) : null;
                          }),
                        );
                      }}
                    />
                    {singlePage && (
                      <span className="product-upload-content" aria-hidden="true">
                        {photos[index] && <img loading="lazy" src={photos[index]} alt="" />}
                        <strong>
                          {photoNames[index] ||
                            lang(
                              locale,
                              'Choisir ou déposer une photo',
                              'اختر صورة أو اسحبها هنا',
                              'Choose or drop a photo',
                            )}
                        </strong>
                        <small>JPEG, PNG, WebP · 5 Mo max.</small>
                      </span>
                    )}
                  </div>
                  {errorFor(name)}
                </div>
              ))}
            </section>
          )}
          <section
            ref={(el) => {
              sections.current.names = el;
            }}
            hidden={!singlePage && current !== 'names'}
            aria-labelledby="step-names"
          >
            <h2 id="step-names">
              {lang(locale, 'Nom et catégorie', 'الاسم والفئة', 'Name and category')}
            </h2>
            {langTabs}
            {inTabs('title')}
            {oneLanguage}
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
              {errorFor('categoryId')}
            </div>
          </section>
          <section
            ref={(el) => {
              sections.current.description = el;
            }}
            hidden={!singlePage && current !== 'description'}
            aria-labelledby="step-description"
          >
            <h2 id="step-description">{STEP_LABELS.description[locale]}</h2>
            <p className="muted">
              {lang(
                locale,
                `${PRODUCT_DESCRIPTION_MIN} caractères suffisent : ce que c’est, sa taille ou sa matière, ce que contient le colis.`,
                `${PRODUCT_DESCRIPTION_MIN} حرفًا تكفي: ما هو، مقاسه أو مادته، وما يحتويه الطرد.`,
                `${PRODUCT_DESCRIPTION_MIN} characters are enough: what it is, its size or material, what is in the box.`,
              )}
            </p>
            {langTabs}
            {inTabs('description')}
            <label className="check-line help-line">
              <input
                type="checkbox"
                name="helpRequested"
                value="yes"
                checked={help}
                onChange={(event) => set('helpRequested', event.target.checked ? 'yes' : '')}
              />
              {lang(
                locale,
                'Aidez-moi : l’équipe Atlas DZ écrit la description (vous serez prévenu).',
                'ساعدني: يكتب فريق Atlas DZ الوصف (ستصلك إشعار).',
                'Help me: the Atlas DZ team writes the description (you will be notified).',
              )}
            </label>
          </section>
          <section
            ref={(el) => {
              sections.current.details = el;
            }}
            hidden={!singlePage && current !== 'details'}
            aria-labelledby="step-details"
          >
            {singlePage && (
              <div className="product-selling">
                <h2>{lang(locale, 'Prix et stock', 'السعر والمخزون', 'Price and stock')}</h2>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="price">{common.price}</label>
                    <input
                      {...field('price')}
                      required
                      inputMode="decimal"
                      maxLength={11}
                      placeholder="2500"
                      pattern="[0-9]{1,8}([.,][0-9]{1,2})?"
                    />
                    {errorFor('price')}
                  </div>
                  <div className="field">
                    <label htmlFor="quantity">{common.quantity}</label>
                    <input
                      {...field('quantity')}
                      required
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                    />
                    {errorFor('quantity')}
                  </div>
                  <div className="field">
                    <label htmlFor="handlingDays">{common.handling}</label>
                    <input
                      {...field('handlingDays')}
                      required
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                    />
                    {errorFor('handlingDays')}
                  </div>
                </div>
                <p className="muted">
                  {lang(
                    locale,
                    'Avec des options (couleurs, tailles), le stock et le prix de chacune se règlent juste en dessous.',
                    'مع الخيارات (الألوان، المقاسات)، يُضبط مخزون وسعر كل خيار أدناه.',
                    'With options (colours, sizes), each one’s stock and price are set just below.',
                  )}
                </p>
              </div>
            )}
            <h2 id="step-details">{STEP_LABELS.details[locale]}</h2>
            <details className="editor-optional" open>
              <summary>{t.optionsTitle}</summary>
              <fieldset className="spec-fields" id="variant-options" tabIndex={-1}>
                <legend>{t.optionsTitle}</legend>
                <p className="muted">
                  {lang(
                    locale,
                    'Le produit existe en plusieurs couleurs, tailles ou modèles ? Touchez les valeurs, ou ajoutez les vôtres. Avec deux types, chaque combinaison devient une option.',
                    'هل للمنتج عدة ألوان أو مقاسات أو طرازات؟ اختر القيم أو أضف قيمك. مع نوعين تصبح كل تركيبة خيارًا.',
                    'Does the product come in several colours, sizes or styles? Tap the values, or add your own. With two kinds, each combination becomes an option.',
                  )}{' '}
                  {revision?.variants ? t.optionsKept : ''}
                </p>
                <input type="hidden" name="variantKind" value={fields['variantKind'] ?? ''} />
                <input type="hidden" name="variantLabels" value={fields['variantLabels'] ?? ''} />
                <VariantPicker
                  key={hasDraft ? 'draft' : 'start'}
                  locale={locale}
                  kind={fields['variantKind'] ?? ''}
                  labels={labels}
                  onChange={(kind, next) => {
                    set('variantKind', kind);
                    set('variantLabels', next.join(', '));
                  }}
                />
                {errorFor('variant-options')}
                {singlePage && labels.length > 1 && (
                  <div className="option-offers">
                    <input type="hidden" name="optionOffers" value={fields['optionOffers'] ?? ''} />
                    <strong>
                      {lang(
                        locale,
                        'Stock et prix par option',
                        'المخزون والسعر لكل خيار',
                        'Stock and price per option',
                      )}
                    </strong>
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">{lang(locale, 'Option', 'الخيار', 'Option')}</th>
                          <th scope="col">{common.price}</th>
                          <th scope="col">{common.quantity}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {labels.map((label, index) => {
                          const row = optionRow(label);
                          return (
                            <tr key={label}>
                              <th scope="row">{label}</th>
                              <td>
                                <input
                                  id={`option-price-${index}`}
                                  aria-label={`${common.price} · ${label}`}
                                  value={row.price}
                                  required
                                  inputMode="decimal"
                                  maxLength={11}
                                  pattern="[0-9]{1,8}([.,][0-9]{1,2})?"
                                  onChange={(event) =>
                                    setOptionRow(label, { price: event.target.value })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  id={`option-quantity-${index}`}
                                  aria-label={`${common.quantity} · ${label}`}
                                  value={row.quantity}
                                  required
                                  type="number"
                                  min={0}
                                  max={1000000}
                                  step={1}
                                  onChange={(event) =>
                                    setOptionRow(label, { quantity: event.target.value })
                                  }
                                />
                                {row.quantity === '0' && (
                                  <small className="muted">
                                    {' '}
                                    {lang(locale, 'épuisé', 'نفد', 'sold out')}
                                  </small>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </fieldset>
            </details>
            <details
              className="editor-optional"
              open={PRODUCT_SPEC_KEYS.some((key) => Boolean(fields[specField(key)]))}
            >
              <summary>
                {lang(
                  locale,
                  'Plus de détails (facultatif) : marque, modèle, caractéristiques',
                  'تفاصيل أخرى (اختياري): العلامة، الطراز، الخصائص',
                  'More details (optional): brand, model, characteristics',
                )}
              </summary>
              <fieldset className="brand-model">
                <legend>
                  {lang(locale, 'Marque et modèle', 'العلامة والطراز', 'Brand and model')}
                </legend>
                <p className="muted">
                  {lang(
                    locale,
                    'Les clients cherchent souvent par marque et modèle.',
                    'يبحث الزبائن غالبًا بالعلامة والطراز.',
                    'Customers often search by brand and model.',
                  )}
                </p>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={fields[specField('brand')] === NO_BRAND}
                    onChange={(event) =>
                      set(specField('brand'), event.target.checked ? NO_BRAND : '')
                    }
                  />
                  {lang(
                    locale,
                    'Sans marque / fait main',
                    'بدون علامة / صنع يدوي',
                    'No brand / handmade',
                  )}
                </label>
                <div className="field">
                  <label htmlFor={specField('brand')}>{PRODUCT_SPEC_LABELS.brand[locale]}</label>
                  <input
                    {...field(specField('brand'))}
                    maxLength={120}
                    readOnly={fields[specField('brand')] === NO_BRAND}
                    placeholder={lang(
                      locale,
                      'ex. Tefal, Samsung',
                      'مثال: Tefal، Samsung',
                      'e.g. Tefal, Samsung',
                    )}
                  />
                  {errorFor(specField('brand'))}
                </div>
                <div className="field">
                  <label htmlFor={specField('model')}>{PRODUCT_SPEC_LABELS.model[locale]}</label>
                  <input
                    {...field(specField('model'))}
                    maxLength={120}
                    placeholder={
                      fields[specField('brand')] === NO_BRAND
                        ? lang(
                            locale,
                            'votre référence, ex. Carafe fleur 6 verres',
                            'مرجعك، مثال: إبريق زهور 6 كؤوس',
                            'your reference, e.g. Flower carafe 6 glasses',
                          )
                        : lang(
                            locale,
                            'ex. Easy Fry XXL EY701',
                            'مثال: Easy Fry XXL EY701',
                            'e.g. Easy Fry XXL EY701',
                          )
                    }
                  />
                  {errorFor(specField('model'))}
                </div>
              </fieldset>

              <fieldset className="spec-fields">
                <legend>{t.specsTitle}</legend>
                <p className="muted">{t.specsNote}</p>
                {PRODUCT_SPEC_KEYS.filter((key) => key !== 'brand' && key !== 'model').map(
                  (key) => (
                    <div className="field" key={key}>
                      <label htmlFor={specField(key)}>{PRODUCT_SPEC_LABELS[key][locale]}</label>
                      <input {...field(specField(key))} maxLength={120} />
                    </div>
                  ),
                )}
              </fieldset>
            </details>
          </section>
          <section
            ref={(el) => {
              sections.current.review = el;
            }}
            hidden={singlePage || current !== 'review'}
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
            {singlePage && (
              <a className="button secondary" href={`/products?lang=${locale}`}>
                {lang(locale, 'Annuler', 'إلغاء', 'Cancel')}
              </a>
            )}
            <button type="button" className="button secondary" onClick={saveDraft}>
              {lang(locale, 'Enregistrer le brouillon', 'حفظ المسودة', 'Save draft')}
            </button>
            {!singlePage && step > 0 && (
              <button type="button" className="button secondary" onClick={() => go(step - 1)}>
                ← {STEP_LABELS[steps[step - 1] ?? 'names'][locale]}
              </button>
            )}
            {singlePage || current === 'review' ? (
              // Its own key: React must not turn the "Continuer" button into this one during
              // the click, or the browser would send the form at once.
              <button
                key="send"
                type="submit"
                className="button"
                disabled={pending || categories.length === 0}
              >
                {pending
                  ? common.submitting
                  : singlePage
                    ? lang(locale, 'Enregistrer le produit', 'حفظ المنتج', 'Save product')
                    : t.submit}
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
                  'Brouillon gardé sur cet appareil, textes et photos : vous pouvez reprendre plus tard.',
                  'المسودة محفوظة على هذا الجهاز، النصوص والصور: يمكنك المتابعة لاحقًا.',
                  'Draft kept on this device, texts and photos: you can come back later.',
                )
              : lang(
                  locale,
                  'Vos textes sont gardés sur cet appareil pendant que vous écrivez.',
                  'تُحفظ نصوصك على هذا الجهاز أثناء الكتابة.',
                  'Your texts are kept on this device while you write.',
                )}{' '}
            {savedAt && (
              <strong role="status">
                {lang(
                  locale,
                  `Enregistré à ${savedAt}.`,
                  `حُفظ على ${savedAt}.`,
                  `Saved at ${savedAt}.`,
                )}{' '}
              </strong>
            )}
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
              <img loading="lazy" src={photoUrl} alt="" />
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
          {singlePage ? (
            <div className="product-preview-selling">
              <strong>
                <bdi>{fields['price'] || '—'}</bdi> {locale === 'ar' ? 'دج' : 'DA'}
              </strong>
              <small>
                {common.quantity}: <bdi>{fields['quantity'] || '0'}</bdi>
              </small>
            </div>
          ) : (
            <small>
              {lang(
                locale,
                'Le prix et le stock se fixent après validation.',
                'يُحدَّد السعر والمخزون بعد الموافقة.',
                'Price and stock are set after approval.',
              )}
            </small>
          )}
        </aside>
      </div>
    </form>
  );
}
export function ProductReviewForm({
  locale,
  submission,
  decision: initialDecision,
}: {
  readonly locale: Locale;
  readonly submission: ProductSubmission;
  readonly decision?: 'APPROVED' | 'REJECTED';
}) {
  const [state, action, pending] = useActionState(reviewProductAction, {});
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | ''>(initialDecision ?? '');
  const t = productsCopy[locale];
  // A new product needs a photo from its proposal (the API refuses it too).
  const missingPhoto =
    submission.revisionOfSubmissionId === null && (submission.proposalPhotos?.length ?? 0) === 0;
  return (
    <form action={action} className="offer-form product-form">
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="id" value={submission.id} />
      <input type="hidden" name="version" value={submission.rowVersion} />
      <fieldset disabled={pending} className="moderation-choice">
        <legend>
          {lang(locale, 'Choisir une décision', 'اختيار القرار', 'Choose a decision')}
        </legend>
        <label>
          <input
            type="radio"
            name="decision"
            value="APPROVED"
            checked={decision === 'APPROVED'}
            onChange={() => setDecision('APPROVED')}
          />
          {t.approved}
        </label>
        <label>
          <input
            type="radio"
            name="decision"
            value="REJECTED"
            checked={decision === 'REJECTED'}
            onChange={() => setDecision('REJECTED')}
          />
          {t.rejected}
        </label>
      </fieldset>
      {decision === 'APPROVED' && (submission.helpRequested || submission.missingLanguage) && (
        // The team writes what the seller asked for or left out (owner, 2026-12-11).
        <fieldset className="spec-fields team-texts">
          <legend>
            {lang(
              locale,
              'Textes à écrire par l’équipe',
              'نصوص يكتبها الفريق',
              'Texts for the team to write',
            )}
          </legend>
          <p className="muted">
            {submission.helpRequested
              ? lang(
                  locale,
                  'Le vendeur a demandé de l’aide pour la description : écrivez-la en français et en arabe.',
                  'طلب البائع المساعدة في الوصف: اكتبه بالفرنسية والعربية.',
                  'The seller asked for help with the description: write it in French and Arabic.',
                )
              : lang(
                  locale,
                  'Le vendeur a écrit dans une seule langue : ajoutez l’autre.',
                  'كتب البائع بلغة واحدة: أضف الأخرى.',
                  'The seller wrote in one language: add the other.',
                )}
          </p>
          {(
            [
              ['titleFr', 'Nom — français', submission.missingLanguage === 'fr', 'fr'],
              ['titleAr', 'Nom — arabe', submission.missingLanguage === 'ar', 'ar'],
              [
                'descriptionFr',
                'Description — français',
                submission.helpRequested || submission.missingLanguage === 'fr',
                'fr',
              ],
              [
                'descriptionAr',
                'Description — arabe',
                submission.helpRequested || submission.missingLanguage === 'ar',
                'ar',
              ],
            ] as const
          )
            .filter(([, , needed]) => needed)
            .map(([key, label, , language]) => (
              <div className="field" key={key}>
                <label htmlFor={`team_${key}`}>{label}</label>
                {key.startsWith('title') ? (
                  <input
                    id={`team_${key}`}
                    name={`team_${key}`}
                    required
                    maxLength={500}
                    lang={language}
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                  />
                ) : (
                  <textarea
                    id={`team_${key}`}
                    name={`team_${key}`}
                    required
                    rows={4}
                    maxLength={8000}
                    lang={language}
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                  />
                )}
              </div>
            ))}
        </fieldset>
      )}
      {missingPhoto && (
        <p className="notice">
          {lang(
            locale,
            'Approbation indisponible : une photo est requise. Vous pouvez refuser avec un motif.',
            'الموافقة غير متاحة: يلزم إرفاق صورة. يمكنك الرفض مع ذكر السبب.',
            'Approval unavailable: a photo is required. You can reject with a reason.',
          )}
        </p>
      )}
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'conflict' ? t.conflict : copy[locale][state.error]}
        </p>
      )}
      <label className="moderation-confirm">
        <input
          key={decision}
          type="checkbox"
          name="confirm"
          value="yes"
          required
          disabled={pending}
        />
        {lang(
          locale,
          'J’ai examiné ce produit et je confirme cette décision.',
          'راجعت هذا المنتج وأؤكد هذا القرار.',
          'I have inspected this product and confirm this decision.',
        )}
      </label>
      {decision === 'REJECTED' && (
        <div className="field">
          <label htmlFor={`reason-${submission.id}`}>{t.reason}</label>
          <textarea
            id={`reason-${submission.id}`}
            name="reason"
            maxLength={1000}
            required
            disabled={pending}
            defaultValue={state.reason ?? ''}
          />
        </div>
      )}
      <button
        className={decision === 'APPROVED' ? 'button' : 'button secondary'}
        disabled={pending || !decision || (decision === 'APPROVED' && missingPhoto)}
      >
        {pending
          ? copy[locale].submitting
          : lang(locale, 'Enregistrer la décision', 'حفظ القرار', 'Save decision')}
      </button>
    </form>
  );
}
