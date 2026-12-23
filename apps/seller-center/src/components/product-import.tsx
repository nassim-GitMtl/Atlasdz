'use client';

import { useMemo, useState } from 'react';
import { importProductAction } from '@/app/product-actions';
import { href, lang, type Locale } from '@/lib/i18n';
import {
  readProductImport,
  MAX_IMPORT_PRODUCTS,
  type ImportCategory,
  type ImportedProduct,
  type ImportIssue,
} from '@/lib/product-import';

const ISSUES: Record<ImportIssue, readonly [string, string, string]> = {
  TITLE_REQUIRED: ['nom manquant', 'الاسم ناقص', 'name missing'],
  CATEGORY_UNKNOWN: ['catégorie inconnue', 'فئة غير معروفة', 'unknown category'],
  PRICE_INVALID: [
    'prix manquant ou invalide',
    'السعر ناقص أو غير صالح',
    'price missing or invalid',
  ],
  STOCK_INVALID: ['stock invalide', 'المخزون غير صالح', 'invalid stock'],
  DESCRIPTION_TOO_SHORT: [
    'description trop courte (40 caractères, ou laissez vide pour que l’équipe l’écrive)',
    'الوصف قصير جدًا (40 حرفًا، أو اتركه فارغًا ليكتبه الفريق)',
    'description too short (40 characters, or leave it empty for the team to write it)',
  ],
  INVALID: ['ligne invalide', 'سطر غير صالح', 'invalid line'],
};
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type Sent = 'sending' | 'sent' | 'approved' | string;

/** Spreadsheet → checked lines → one photo each → sent for approval (owner, 2026-12-20). */
export function ProductImport({
  locale,
  categories,
}: {
  readonly locale: Locale;
  readonly categories: readonly ImportCategory[];
}) {
  const say = (words: readonly [string, string, string]) => lang(locale, ...words);
  const [file, setFile] = useState<{
    products: readonly ImportedProduct[];
    tooMany: boolean;
  } | null>(null);
  const [wrongFile, setWrongFile] = useState(false);
  const [fileName, setFileName] = useState('');
  const [photos, setPhotos] = useState<Record<number, { file: File; url: string }>>({});
  const [badPhoto, setBadPhoto] = useState<number | null>(null);
  const [sent, setSent] = useState<Record<number, Sent>>({});
  const [busy, setBusy] = useState(false);

  const ready = useMemo(
    () => (file?.products ?? []).filter((product) => product.input !== null),
    [file],
  );
  const broken = (file?.products ?? []).filter((product) => product.input === null);
  const sendable = ready.filter((product) => photos[product.line] && !sent[product.line]);
  const done = ready.filter((product) => ['sent', 'approved'].includes(sent[product.line] ?? ''));

  const read = async (chosen: File | undefined) => {
    setWrongFile(false);
    setPhotos({});
    setSent({});
    setFileName(chosen?.name ?? '');
    if (!chosen) return setFile(null);
    const ids = new Map<number, string>();
    const result = readProductImport(await chosen.text(), categories, (line) => {
      const id = ids.get(line) ?? crypto.randomUUID();
      ids.set(line, id);
      return id;
    });
    if (result === null) setWrongFile(true);
    setFile(result);
  };

  const sendAll = async () => {
    setBusy(true);
    for (const product of sendable) {
      const photo = photos[product.line];
      if (!photo || !product.input) continue;
      setSent((now) => ({ ...now, [product.line]: 'sending' }));
      const form = new FormData();
      form.set('product', JSON.stringify(product.input));
      form.set('photo1', photo.file);
      const result = await importProductAction(form).catch(() => ({
        ok: false as const,
        error: 'unavailable',
      }));
      setSent((now) => ({
        ...now,
        [product.line]: result.ok ? (result.approved ? 'approved' : 'sent') : result.error,
      }));
    }
    setBusy(false);
  };

  return (
    <div className="product-import">
      <section className="panel panel--pad">
        <h2>{say(['1. Le modèle', '1. النموذج', '1. The template'])}</h2>
        <p>
          {say([
            'Une ligne par produit : nom (ou nom arabe), catégorie, marque, modèle, prix en DA, stock, description. Laissez la description vide pour que l’équipe Atlas DZ l’écrive.',
            'سطر لكل منتج: الاسم (أو الاسم بالعربية)، الفئة، العلامة، الطراز، السعر بالدينار، المخزون، الوصف. اترك الوصف فارغًا ليكتبه فريق أطلس دي زد.',
            'One line per product: name (or Arabic name), category, brand, model, price in DZD, stock, description. Leave the description empty for the Atlas DZ team to write it.',
          ])}
        </p>
        <p className="muted">
          {say(['Catégories : ', 'الفئات: ', 'Categories: '])}
          {categories
            .map((category) =>
              lang(
                locale,
                category.title.fr,
                category.title.ar,
                category.title.en ?? category.title.fr,
              ),
            )
            .join(' · ')}
        </p>
        <a className="button secondary" href="/products/import/template" download>
          {say(['Télécharger le modèle', 'تنزيل النموذج', 'Download the template'])}
        </a>
      </section>

      <section className="panel panel--pad">
        <h2>{say(['2. Votre fichier', '2. ملفك', '2. Your file'])}</h2>
        <label className="product-import__drop">
          {/* Our own button: the browser's one is in English and spills out of the box. */}
          <input
            className="product-import__input"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void read(event.target.files?.[0])}
          />
          <span className="button secondary" aria-hidden="true">
            {say(['Choisir le fichier', 'اختيار الملف', 'Choose the file'])}
          </span>
          {fileName && <strong className="product-import__name">{fileName}</strong>}
          <span>
            {say([
              'Fichier .csv (Excel : Enregistrer sous › CSV UTF-8)',
              'ملف .csv (Excel: حفظ باسم › CSV UTF-8)',
              '.csv file (Excel: Save as › CSV UTF-8)',
            ])}
          </span>
        </label>
        {wrongFile && (
          <p className="notice error" role="alert">
            {say([
              'Ce fichier n’a pas les colonnes du modèle. Téléchargez le modèle et gardez sa première ligne.',
              'هذا الملف لا يحتوي أعمدة النموذج. نزّل النموذج واحتفظ بسطره الأول.',
              'This file does not have the template’s columns. Download the template and keep its first line.',
            ])}
          </p>
        )}
        {file && (
          <div role="status">
            <p>
              <strong>
                ✓ {ready.length} {say(['produit(s) prêt(s)', 'منتج جاهز', 'product(s) ready'])}
              </strong>
            </p>
            {broken.length > 0 && (
              <ul className="product-import__issues">
                {broken.map((product) => (
                  <li key={product.line}>
                    ✕ {say(['Ligne', 'السطر', 'Line'])} {product.line}
                    {product.title ? ` (${product.title})` : ''} :{' '}
                    {product.issues.map((issue) => say(ISSUES[issue])).join(', ')}
                  </li>
                ))}
              </ul>
            )}
            {file.tooMany && (
              <p className="notice warning">
                {lang(
                  locale,
                  `Seules les ${MAX_IMPORT_PRODUCTS} premières lignes sont lues. Importez le reste dans un second fichier.`,
                  `تُقرأ أول ${MAX_IMPORT_PRODUCTS} سطر فقط. استورد الباقي في ملف ثانٍ.`,
                  `Only the first ${MAX_IMPORT_PRODUCTS} lines are read. Import the rest in a second file.`,
                )}
              </p>
            )}
          </div>
        )}
      </section>

      {ready.length > 0 && (
        <section className="panel panel--pad">
          <h2>
            {say(['3. Une photo par produit', '3. صورة لكل منتج', '3. One photo per product'])}
          </h2>
          <p className="muted">
            {say([
              'JPEG, PNG ou WebP, 5 Mo au plus. Vous pourrez en ajouter d’autres ensuite.',
              'JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى. يمكنك إضافة صور أخرى لاحقًا.',
              'JPEG, PNG or WebP, 5 MB at most. You can add more later.',
            ])}
          </p>
          <ul className="product-import__grid">
            {ready.map((product) => {
              const photo = photos[product.line];
              const state = sent[product.line];
              return (
                <li key={product.line} className="product-import__tile">
                  <label>
                    {photo ? (
                      <img loading="lazy" src={photo.url} alt="" />
                    ) : (
                      <span className="product-import__add">+ 📷</span>
                    )}
                    <input
                      type="file"
                      accept={PHOTO_TYPES.join(',')}
                      disabled={busy || ['sending', 'sent', 'approved'].includes(state ?? '')}
                      onChange={(event) => {
                        const chosen = event.target.files?.[0];
                        if (!chosen) return;
                        if (chosen.size > 5 * 1024 * 1024 || !PHOTO_TYPES.includes(chosen.type)) {
                          setBadPhoto(product.line);
                          return;
                        }
                        setBadPhoto(null);
                        setPhotos((now) => {
                          const before = now[product.line];
                          if (before) URL.revokeObjectURL(before.url);
                          return {
                            ...now,
                            [product.line]: { file: chosen, url: URL.createObjectURL(chosen) },
                          };
                        });
                      }}
                    />
                  </label>
                  <strong>{product.title}</strong>
                  {badPhoto === product.line && (
                    <small className="form-error">
                      {say([
                        'Photo refusée (type ou taille)',
                        'صورة مرفوضة (النوع أو الحجم)',
                        'Photo refused (type or size)',
                      ])}
                    </small>
                  )}
                  {state === 'sending' && (
                    <small>{say(['Envoi…', 'جارٍ الإرسال…', 'Sending…'])}</small>
                  )}
                  {state === 'sent' && (
                    <small>✓ {say(['En validation', 'قيد المراجعة', 'Under review'])}</small>
                  )}
                  {state === 'approved' && <small>✓ {say(['Publié', 'منشور', 'Published'])}</small>}
                  {state && !['sending', 'sent', 'approved'].includes(state) && (
                    <small className="form-error">
                      {say([
                        'Non envoyé, réessayez',
                        'لم يُرسل، أعد المحاولة',
                        'Not sent, try again',
                      ])}
                    </small>
                  )}
                </li>
              );
            })}
          </ul>
          {(busy || done.length < ready.length) && (
            <button
              type="button"
              className="button"
              disabled={busy || sendable.length === 0}
              onClick={() => void sendAll()}
            >
              {busy
                ? lang(
                    locale,
                    `Envoi… ${done.length}/${ready.length}`,
                    `جارٍ الإرسال… ${done.length}/${ready.length}`,
                    `Sending… ${done.length}/${ready.length}`,
                  )
                : lang(
                    locale,
                    `Envoyer ${sendable.length} produit(s) en validation`,
                    `إرسال ${sendable.length} منتج للمراجعة`,
                    `Send ${sendable.length} product(s) for approval`,
                  )}
            </button>
          )}
          {!busy && done.length === ready.length && (
            <p className="notice success" role="status">
              {say([
                '✓ Tous les produits sont envoyés.',
                '✓ أُرسلت كل المنتجات.',
                '✓ All products are sent.',
              ])}{' '}
              <a href={href('/products', locale)}>
                {say(['Voir mes produits', 'عرض منتجاتي', 'See my products'])}
              </a>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
