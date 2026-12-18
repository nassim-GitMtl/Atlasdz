'use client';

import { useActionState, useEffect, useState } from 'react';
import { addToListAction, editListAction } from '@/app/favorites/actions';
import { FAVORITES_KEY, readList } from '@/lib/device-lists';
import { lang, type Locale } from '@/lib/i18n';
import type { Wishlist } from '@/lib/wishlists-api';

type ListChoice = Pick<Wishlist, 'id' | 'name'>;

/** Pick a list or name a new one; the products to add go as `slug` fields. */
function ListPicker({
  lists,
  locale,
  id,
}: {
  readonly lists: readonly ListChoice[];
  readonly locale: Locale;
  readonly id: string;
}) {
  const [choice, setChoice] = useState(lists[0]?.id ?? 'new');
  return (
    <>
      <label htmlFor={`${id}-list`}>{lang(locale, 'Liste', 'القائمة', 'List')}</label>
      <select
        id={`${id}-list`}
        name="list"
        value={choice}
        onChange={(event) => setChoice(event.target.value)}
      >
        {lists.map((list) => (
          <option key={list.id} value={list.id}>
            {list.name}
          </option>
        ))}
        <option value="new">{lang(locale, 'Nouvelle liste…', 'قائمة جديدة…', 'New list…')}</option>
      </select>
      {choice === 'new' && (
        <>
          <label htmlFor={`${id}-name`}>
            {lang(locale, 'Nom de la liste', 'اسم القائمة', 'List name')}
          </label>
          <input
            id={`${id}-name`}
            name="newName"
            required
            maxLength={60}
            placeholder={lang(
              locale,
              'Ex. : Cadeaux, Maison…',
              'مثال: هدايا، المنزل…',
              'E.g. Gifts, Home…',
            )}
          />
        </>
      )}
    </>
  );
}

/** « Ajouter à une liste » on a product page (signed-in clients; owner, 2026-12-18). */
export function AddToList({
  slug,
  lists,
  locale,
}: {
  readonly slug: string;
  readonly lists: readonly ListChoice[];
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(addToListAction, {});
  return (
    <details className="add-to-list">
      <summary>{lang(locale, 'Ajouter à une liste', 'أضف إلى قائمة', 'Add to a list')}</summary>
      <form action={action} className="auth-form" key={state.done ?? 'new'}>
        <input type="hidden" name="slug" value={slug} />
        <ListPicker lists={lists} locale={locale} id={`add-${slug}`} />
        <button className="button button--secondary" type="submit" disabled={pending}>
          {lang(locale, 'Ajouter', 'أضف', 'Add')}
        </button>
      </form>
      {state.done && (
        <p role="status" className="notice success">
          {lang(locale, 'Ajouté à la liste.', 'أُضيف إلى القائمة.', 'Added to the list.')}
        </p>
      )}
      {state.error && (
        <p role="alert" className="form-error">
          {lang(
            locale,
            'Non ajouté. Réessayez.',
            'لم تتم الإضافة. أعد المحاولة.',
            'Not added. Try again.',
          )}
        </p>
      )}
    </details>
  );
}

/** Copies the favorites saved on this device into a list on the account. */
export function CopyFavorites({
  lists,
  locale,
}: {
  readonly lists: readonly ListChoice[];
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(addToListAction, {});
  const [device, setDevice] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setDevice(readList(FAVORITES_KEY, 200));
    sync();
    window.addEventListener('atlas-favorites', sync);
    return () => window.removeEventListener('atlas-favorites', sync);
  }, []);
  if (device.length === 0) return null;
  return (
    <form action={action} className="auth-form copy-favorites" key={state.done ?? 'new'}>
      <p>
        {lang(
          locale,
          `${device.length} favori(s) sur cet appareil : gardez-les dans votre compte.`,
          `${device.length} مفضلة على هذا الجهاز: احفظها في حسابك.`,
          `${device.length} favourite(s) on this device: keep them in your account.`,
        )}
      </p>
      {device.map((slug) => (
        <input key={slug} type="hidden" name="slug" value={slug} />
      ))}
      <ListPicker lists={lists} locale={locale} id="copy" />
      <button className="button button--secondary" type="submit" disabled={pending}>
        {lang(locale, 'Copier dans la liste', 'انسخ إلى القائمة', 'Copy to the list')}
      </button>
      {state.done && (
        <p role="status" className="notice success">
          {lang(locale, 'Favoris copiés.', 'تم نسخ المفضلة.', 'Favourites copied.')}
        </p>
      )}
      {state.error && (
        <p role="alert" className="form-error">
          {lang(
            locale,
            'Copie impossible. Réessayez.',
            'تعذر النسخ. أعد المحاولة.',
            'Could not copy. Try again.',
          )}
        </p>
      )}
    </form>
  );
}

/** Rename, share, take products out of, or delete one list. */
export function ListEditor({
  list,
  titles,
  shareUrl,
  locale,
}: {
  readonly list: Wishlist;
  readonly titles: Readonly<Record<string, string>>;
  readonly shareUrl: string | null;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(editListAction, {});
  const [copied, setCopied] = useState(false);
  return (
    <div className="list-editor">
      {shareUrl && (
        <p className="list-editor__share">
          {lang(locale, 'Lien de partage :', 'رابط المشاركة:', 'Share link:')}{' '}
          <input readOnly value={shareUrl} aria-label={lang(locale, 'Lien', 'الرابط', 'Link')} />{' '}
          <button
            type="button"
            className="button button--secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(shareUrl)
                .then(() => setCopied(true))
                .catch(() => setCopied(false))
            }
          >
            {copied
              ? lang(locale, 'Copié', 'نُسخ', 'Copied')
              : lang(locale, 'Copier', 'انسخ', 'Copy')}
          </button>
        </p>
      )}
      <details>
        <summary>{lang(locale, 'Modifier la liste', 'تعديل القائمة', 'Edit the list')}</summary>
        <form action={action} className="auth-form">
          <input type="hidden" name="list" value={list.id} />
          <label htmlFor={`rename-${list.id}`}>{lang(locale, 'Nom', 'الاسم', 'Name')}</label>
          <input id={`rename-${list.id}`} name="name" defaultValue={list.name} maxLength={60} />
          <button
            className="button button--secondary"
            name="intent"
            value="rename"
            disabled={pending}
          >
            {lang(locale, 'Renommer', 'إعادة التسمية', 'Rename')}
          </button>
          {list.slugs.length > 0 && (
            <>
              <label htmlFor={`drop-${list.id}`}>
                {lang(locale, 'Retirer un produit', 'إزالة منتج', 'Remove a product')}
              </label>
              <select id={`drop-${list.id}`} name="slug">
                {list.slugs.map((slug) => (
                  <option key={slug} value={slug}>
                    {titles[slug] ?? slug}
                  </option>
                ))}
              </select>
              <button
                className="button button--secondary"
                name="intent"
                value="drop"
                disabled={pending}
              >
                {lang(locale, 'Retirer', 'إزالة', 'Remove')}
              </button>
            </>
          )}
          <button
            className="button button--secondary"
            name="intent"
            value={list.shareToken ? 'unshare' : 'share'}
            disabled={pending}
          >
            {list.shareToken
              ? lang(locale, 'Arrêter le partage', 'إيقاف المشاركة', 'Stop sharing')
              : lang(locale, 'Partager par un lien', 'شارك برابط', 'Share with a link')}
          </button>
          <button
            className="button button--secondary"
            name="intent"
            value="delete"
            disabled={pending}
          >
            {lang(locale, 'Supprimer la liste', 'حذف القائمة', 'Delete the list')}
          </button>
        </form>
        {state.error && (
          <p role="alert" className="form-error">
            {lang(
              locale,
              'Modification impossible. Réessayez.',
              'تعذر التعديل. أعد المحاولة.',
              'Could not change it. Try again.',
            )}
          </p>
        )}
      </details>
    </div>
  );
}
