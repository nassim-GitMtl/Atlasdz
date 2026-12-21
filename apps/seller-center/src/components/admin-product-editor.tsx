'use client';
import { SaveButton } from '@/components/save-button';
import { PRODUCT_SPEC_KEYS, PRODUCT_SPEC_LABELS, type ProductSubmission } from '@atlas/contracts';
import Image from 'next/image';
import { useActionState } from 'react';
import { adminProductContentAction, adminProductPhotoAction } from '@/app/admin/actions';
import { lang, type Locale } from '@/lib/i18n';
import { Saved } from './admin-forms';

/**
 * Staff edit everything on a published product (owner, 2026-12-11): names and descriptions in
 * the three languages, category, brand, model and the other characteristics, and its photos.
 */
export function AdminProductEditor({
  locale,
  productId,
  submission,
  categories,
}: {
  readonly locale: Locale;
  readonly productId: string;
  readonly submission: ProductSubmission;
  readonly categories: readonly { id: string; title: string }[];
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [state, action, pending] = useActionState(adminProductContentAction, {});
  const spec = (key: string) => submission.specs?.find((s) => s.key === key)?.value ?? '';
  const label = (key: (typeof PRODUCT_SPEC_KEYS)[number]) => {
    const words = PRODUCT_SPEC_LABELS[key];
    return locale === 'ar' ? words.ar : locale === 'en' ? words.en : words.fr;
  };
  return (
    <div className="admin-product-editor">
      <form action={action} className="admin-product-form">
        <input type="hidden" name="productId" value={productId} />
        <div className="admin-product-form__grid">
          <label>
            {say('Nom (français)', 'الاسم (فرنسية)', 'Name (French)')}
            <input name="titleFr" defaultValue={submission.title.fr} maxLength={500} required />
          </label>
          <label dir="rtl" lang="ar">
            الاسم (عربية)
            <input name="titleAr" defaultValue={submission.title.ar} maxLength={500} required />
          </label>
          <label>
            {say(
              'Nom (anglais, facultatif)',
              'الاسم (إنجليزية، اختياري)',
              'Name (English, optional)',
            )}
            <input name="titleEn" defaultValue={submission.title.en ?? ''} maxLength={500} />
          </label>
          <label>
            {say('Catégorie', 'الفئة', 'Category')}
            <select name="categoryId" defaultValue={submission.category.id} required>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.title}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            {say('Description (français)', 'الوصف (فرنسية)', 'Description (French)')}
            <textarea
              name="descriptionFr"
              defaultValue={submission.description.fr}
              rows={5}
              maxLength={8000}
              required
            />
          </label>
          <label className="wide" dir="rtl" lang="ar">
            الوصف (عربية)
            <textarea
              name="descriptionAr"
              defaultValue={submission.description.ar}
              rows={5}
              maxLength={8000}
              required
            />
          </label>
          <label className="wide">
            {say(
              'Description (anglais, facultatif)',
              'الوصف (إنجليزية، اختياري)',
              'Description (English, optional)',
            )}
            <textarea
              name="descriptionEn"
              defaultValue={submission.description.en ?? ''}
              rows={3}
              maxLength={8000}
            />
          </label>
        </div>
        <fieldset className="admin-product-form__specs">
          <legend>{say('Caractéristiques', 'الخصائص', 'Characteristics')}</legend>
          {PRODUCT_SPEC_KEYS.map((key) => (
            <label key={key}>
              {label(key)}
              <input name={`spec-${key}`} defaultValue={spec(key)} maxLength={120} />
            </label>
          ))}
        </fieldset>
        <div className="admin-product-form__actions">
          <SaveButton
            className="button"
            locale={locale}
            pending={pending}
            result={state}
            ok={!!state.done && !state.error}
          >
            {say('Enregistrer le produit', 'حفظ المنتج', 'Save the product')}
          </SaveButton>
          <Saved state={state} locale={locale} />
        </div>
      </form>

      <section className="admin-product-photos" aria-labelledby="admin-photos">
        <h3 id="admin-photos">{say('Photos', 'الصور', 'Photos')}</h3>
        <ul className="admin-product-photos__list">
          {submission.imageUrl && (
            <li>
              <Image
                src={submission.imageUrl}
                alt={say('Photo principale', 'الصورة الرئيسية', 'Cover')}
                width={96}
                height={96}
              />
              <span className="badge badge--good">{say('Principale', 'رئيسية', 'Cover')}</span>
              <PhotoButton
                locale={locale}
                productId={productId}
                op="remove-cover"
                label={say('Retirer', 'إزالة', 'Remove')}
                danger
              />
            </li>
          )}
          {(submission.gallery ?? []).map((photo, index) => (
            <li key={photo.id}>
              <Image
                src={photo.url}
                alt={`${say('Photo', 'صورة', 'Photo')} ${index + 2}`}
                width={96}
                height={96}
              />
              <PhotoButton
                locale={locale}
                productId={productId}
                op="cover"
                mediaId={photo.id}
                label={say('Mettre en principale', 'جعلها رئيسية', 'Make cover')}
              />
              <PhotoButton
                locale={locale}
                productId={productId}
                op="remove"
                mediaId={photo.id}
                label={say('Retirer', 'إزالة', 'Remove')}
                danger
              />
            </li>
          ))}
        </ul>
        <AddPhoto locale={locale} productId={productId} />
      </section>
    </div>
  );
}

function PhotoButton({
  locale,
  productId,
  op,
  mediaId,
  label,
  danger,
}: {
  readonly locale: Locale;
  readonly productId: string;
  readonly op: 'cover' | 'remove' | 'remove-cover';
  readonly mediaId?: string;
  readonly label: string;
  readonly danger?: boolean;
}) {
  const [state, action, pending] = useActionState(adminProductPhotoAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="op" value={op} />
      {mediaId && <input type="hidden" name="mediaId" value={mediaId} />}
      <button
        className={`button secondary small${danger ? ' danger' : ''}`}
        type="submit"
        disabled={pending}
      >
        {label}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

function AddPhoto({ locale, productId }: { readonly locale: Locale; readonly productId: string }) {
  const [state, action, pending] = useActionState(adminProductPhotoAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="admin-inline admin-product-photos__add">
      <input type="hidden" name="productId" value={productId} />
      <label>
        {say(
          'Ajouter une photo (JPEG, PNG, WebP, 5 Mo)',
          'إضافة صورة (JPEG، PNG، WebP، 5 ميغا)',
          'Add a photo (JPEG, PNG, WebP, 5 MB)',
        )}{' '}
        <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required />
      </label>
      <select name="op" aria-label={say('Où', 'أين', 'Where')}>
        <option value="add-gallery">
          {say('En photo supplémentaire', 'صورة إضافية', 'As an extra photo')}
        </option>
        <option value="add-cover">
          {say('En photo principale', 'صورة رئيسية', 'As the cover')}
        </option>
      </select>
      <button className="button secondary small" type="submit" disabled={pending}>
        {say('Ajouter', 'إضافة', 'Add')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}
