'use client';

import { productAction } from '@/app/actions';
import { lang, type Locale } from '@/lib/i18n';

/**
 * On each product of the list (owner, 2026-12-18): « Masquer de la boutique » or « Remettre en
 * vente » for its live offers, and « Supprimer » after a confirmation (past orders keep it).
 */
export function ProductActions({
  locale,
  submissionId,
  title,
  offers,
}: {
  readonly locale: Locale;
  readonly submissionId: string;
  readonly title: string;
  readonly offers: readonly { id: string; version: number; hidden: boolean }[];
}) {
  const hidden = offers.length > 0 && offers.every((offer) => offer.hidden);
  const confirmDelete = lang(
    locale,
    `Supprimer « ${title} » ? Il disparaît de votre boutique et des recherches. Les commandes passées le gardent ; les commandes en cours restent à livrer.`,
    `حذف «${title}»؟ سيختفي من متجرك ومن البحث. الطلبات السابقة تحتفظ به، والطلبات الجارية يجب توصيلها.`,
    `Delete “${title}”? It leaves your shop and search. Past orders keep it; orders in progress still need delivering.`,
  );
  return (
    <>
      {offers.length > 0 && (
        <form action={productAction}>
          <input type="hidden" name="lang" value={locale} />
          <input type="hidden" name="submissionId" value={submissionId} />
          <input type="hidden" name="action" value={hidden ? 'SHOW' : 'HIDE'} />
          {offers
            .filter((offer) => offer.hidden === hidden)
            .map((offer) => (
              <input
                key={offer.id}
                type="hidden"
                name="offer"
                value={`${offer.id}:${offer.version}`}
              />
            ))}
          <button className="button secondary" type="submit">
            {hidden
              ? lang(locale, 'Remettre en vente', 'إعادة العرض للبيع', 'Put back on sale')
              : lang(locale, 'Masquer de la boutique', 'إخفاء من المتجر', 'Hide from the shop')}
          </button>
        </form>
      )}
      <form
        action={productAction}
        onSubmit={(event) => {
          if (!window.confirm(confirmDelete)) event.preventDefault();
        }}
      >
        <input type="hidden" name="lang" value={locale} />
        <input type="hidden" name="submissionId" value={submissionId} />
        <input type="hidden" name="action" value="DELETE" />
        <button className="button danger" type="submit">
          {lang(locale, 'Supprimer', 'حذف', 'Delete')}
        </button>
      </form>
    </>
  );
}
