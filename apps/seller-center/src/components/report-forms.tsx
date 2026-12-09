'use client';
import { useActionState } from 'react';
import { decideContentAction, resolveReportsAction } from '@/app/actions';
import { copy, lang, type Locale } from '@/lib/i18n';

/** Staff decision on a reported product: keep it (dismiss) or take it off sale. */
export function ResolveReportsForm({
  productId,
  locale,
  canRemove = true,
}: {
  readonly productId: string;
  readonly locale: Locale;
  /** Removing the product is the administrator's; team members dismiss or escalate. */
  readonly canRemove?: boolean;
}) {
  const [state, action, pending] = useActionState(resolveReportsAction, {});
  if (state.done)
    return (
      <p className="notice success" role="status">
        {lang(locale, 'Signalements traités.', 'تمت معالجة البلاغات.', 'Reports handled.')}
      </p>
    );
  return (
    <form action={action} className="review-actions">
      <input type="hidden" name="productId" value={productId} />
      {state.error && (
        <p className="notice error" role="alert">
          {
            copy[locale][
              state.error === 'csrf'
                ? 'csrf'
                : state.error === 'unauthorized'
                  ? 'unauthorized'
                  : 'unavailable'
            ]
          }
        </p>
      )}
      <button
        className="button secondary small"
        type="submit"
        name="action"
        value="DISMISS"
        disabled={pending}
      >
        {lang(locale, 'Classer sans suite', 'حفظ دون إجراء', 'Dismiss')}
      </button>
      {canRemove && (
        <button
          className="button danger small"
          type="submit"
          name="action"
          value="REMOVE_PRODUCT"
          disabled={pending}
        >
          {lang(locale, 'Retirer le produit', 'سحب المنتج', 'Remove the product')}
        </button>
      )}
    </form>
  );
}

/** Staff decision on reported content: keep it, or remove it for everyone. */
export function DecideContentForm({
  kind,
  targetId,
  sellerHref,
  locale,
}: {
  readonly kind: 'REVIEW' | 'QUESTION' | 'ANSWER' | 'SELLER';
  readonly targetId: string;
  /** A reported shop is handled on its seller file, not removed from here. */
  readonly sellerHref?: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(decideContentAction, {});
  if (state.done)
    return (
      <p className="notice success" role="status">
        {lang(locale, 'Décision enregistrée.', 'تم حفظ القرار.', 'Decision saved.')}
      </p>
    );
  return (
    <form action={action} className="review-actions">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="targetId" value={targetId} />
      {state.error && (
        <p className="notice error" role="alert">
          {
            copy[locale][
              state.error === 'csrf'
                ? 'csrf'
                : state.error === 'unauthorized'
                  ? 'unauthorized'
                  : 'unavailable'
            ]
          }
        </p>
      )}
      <button
        className="button secondary small"
        type="submit"
        name="decision"
        value="KEEP"
        disabled={pending}
      >
        {lang(locale, 'Garder', 'إبقاء', 'Keep')}
      </button>
      {kind === 'SELLER' ? (
        sellerHref ? (
          <a className="button small" href={sellerHref}>
            {lang(locale, 'Ouvrir la fiche', 'فتح الملف', 'Open the file')}
          </a>
        ) : null
      ) : (
        <button
          className="button danger small"
          type="submit"
          name="decision"
          value="REMOVE"
          disabled={pending}
        >
          {lang(locale, 'Retirer pour tous', 'حذف للجميع', 'Remove for everyone')}
        </button>
      )}
    </form>
  );
}
