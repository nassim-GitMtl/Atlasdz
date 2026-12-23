'use client';
import { SaveButton } from '@/components/save-button';
import Image from 'next/image';
import Link from 'next/link';
import { DotsThree, Minus, Package, Plus } from '@phosphor-icons/react';
import { useActionState, useState } from 'react';
import { quickUpdateOffersAction } from '@/app/actions';
import { copy, href, lang, type Locale } from '@/lib/i18n';

export interface OfferRow {
  readonly id: string;
  readonly productId: string;
  readonly title: string;
  /** Category, shown under the title. */
  readonly detail: string | null;
  readonly imageUrl: string | null;
  readonly status:
    'APPROVED' | 'PENDING_REVIEW' | 'REJECTED' | 'SUSPENDED' | 'PAUSED' | 'WITHDRAWN';
  readonly version: number;
  /** Price as the seller types it, in dinars ("1500" or "1500.50"). */
  readonly price: string;
  readonly priceLabel: string;
  readonly stock: number;
  readonly handling: string;
  /** Live and pending offers; refused or suspended ones are corrected from their own page. */
  readonly editable: boolean;
  /** Promotion, refusal reason or customers waiting for a restock. */
  readonly notes: readonly string[];
}

type Values = Readonly<Record<string, { readonly price: string; readonly stock: string }>>;
const LOW_STOCK = 5;
const asStock = (value: string) =>
  /^\d{1,7}$/.test(value.trim()) && Number(value.trim()) <= 1_000_000 ? Number(value.trim()) : null;
/** "1 500,50" → 1500.5; null when it is not a price. */
const asDinars = (value: string) => {
  const text = value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^\d{1,8}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
};

/**
 * The seller's offers with price and stock editable in place. Several offers can be selected to
 * put them out of stock, restock them or change their price by a percentage; nothing is saved
 * until "Enregistrer", and only the rows that changed are sent (each with the version shown, so
 * an edit made elsewhere meanwhile is refused instead of overwritten).
 */
export function OfferTable({
  locale,
  rows,
}: {
  readonly locale: Locale;
  readonly rows: readonly OfferRow[];
}) {
  const t = copy[locale];
  const [state, action, pending] = useActionState(quickUpdateOffersAction, {});
  const [values, setValues] = useState<Values>({});
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [restockTo, setRestockTo] = useState('10');
  const [percent, setPercent] = useState('-10');
  const failed = new Map(state.failed?.map((item) => [item.id, item.reason]));
  const valueOf = (row: OfferRow, all: Values = values) =>
    all[row.id] ?? { price: row.price, stock: String(row.stock) };
  const editable = rows.filter((row) => row.editable);
  const changed = editable.filter((row) => {
    const value = valueOf(row);
    return value.price.trim() !== row.price || value.stock.trim() !== String(row.stock);
  });
  const set = (row: OfferRow, patch: Partial<{ price: string; stock: string }>) =>
    setValues((all) => ({ ...all, [row.id]: { ...valueOf(row, all), ...patch } }));
  const onSelected = (patch: (row: OfferRow, value: { price: string; stock: string }) => object) =>
    setValues((all) => {
      const next: Record<string, { price: string; stock: string }> = { ...all };
      for (const row of editable)
        if (selected.has(row.id))
          next[row.id] = { ...valueOf(row, all), ...patch(row, valueOf(row, all)) };
      return next;
    });
  const toggle = (id: string) =>
    setSelected((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = editable.length > 0 && editable.every((row) => selected.has(row.id));
  const reason = (value: 'invalid' | 'conflict' | 'unavailable') =>
    value === 'invalid'
      ? lang(
          locale,
          'Valeur refusée (prix > 0, stock entier, promotion encore valide).',
          'قيمة مرفوضة (السعر > 0، كمية صحيحة، التخفيض لا يزال صالحًا).',
          'Value refused (price > 0, whole stock, sale still valid).',
        )
      : value === 'conflict'
        ? lang(
            locale,
            'Modifiée ailleurs entre-temps : rechargez la page.',
            'عُدّلت في مكان آخر: أعد تحميل الصفحة.',
            'Changed elsewhere meanwhile: reload the page.',
          )
        : t.unavailable;
  const changes = (n: number) =>
    lang(
      locale,
      `${n} modification${n > 1 ? 's' : ''} non enregistrée${n > 1 ? 's' : ''}`,
      `${n} تعديل غير محفوظ`,
      `${n} unsaved change${n > 1 ? 's' : ''}`,
    );
  return (
    <form action={action} className="offer-editor">
      <input type="hidden" name="lang" value={locale} />
      {state.error && (
        <p className="notice error" role="alert">
          {t[state.error === 'csrf' ? 'csrf' : 'unauthorized']}
        </p>
      )}
      {state.saved !== undefined && (
        <p className={`notice ${state.failed?.length ? 'error' : 'success'}`} role="status">
          {lang(locale, 'Offres enregistrées : ', 'العروض المحفوظة: ', 'Offers saved: ')}
          {state.saved}
          {state.failed?.length
            ? lang(
                locale,
                ` · non enregistrées : ${state.failed.length}`,
                ` · غير محفوظة: ${state.failed.length}`,
                ` · not saved: ${state.failed.length}`,
              )
            : ''}
        </p>
      )}
      {selected.size > 0 && (
        <div
          className="offer-bulk"
          role="group"
          aria-label={lang(locale, 'Offres sélectionnées', 'العروض المحددة', 'Selected offers')}
        >
          <strong>
            {lang(
              locale,
              `${selected.size} offre${selected.size > 1 ? 's' : ''} sélectionnée${selected.size > 1 ? 's' : ''}`,
              `${selected.size} عرض محدد`,
              `${selected.size} offer${selected.size > 1 ? 's' : ''} selected`,
            )}
          </strong>
          {/* « Mettre en promo » (owner, 2026-12-23): the chosen offers, one cut, one duration. */}
          <Link
            className="button offer-bulk__promo"
            href={`${href('/promotions', locale)}&ids=${[...selected].join(',')}`}
          >
            {lang(locale, 'Mettre en promo', 'وضع تخفيض', 'Put on sale')}
          </Link>
          <button
            type="button"
            className="button secondary"
            onClick={() => onSelected(() => ({ stock: '0' }))}
          >
            {lang(locale, 'Mettre en rupture', 'جعلها نافدة', 'Mark out of stock')}
          </button>
          <span className="offer-bulk__field">
            <button
              type="button"
              className="button secondary"
              disabled={pending || asStock(restockTo) === null}
              onClick={() => onSelected(() => ({ stock: String(asStock(restockTo)) }))}
            >
              {lang(locale, 'Remettre en stock :', 'إعادة التخزين:', 'Restock to:')}
            </button>
            <input
              aria-label={lang(locale, 'Quantité', 'الكمية', 'Quantity')}
              value={restockTo}
              onChange={(event) => setRestockTo(event.target.value)}
              inputMode="numeric"
              maxLength={7}
              dir="ltr"
            />
          </span>
          <span className="offer-bulk__field">
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                const factor = 1 + Number(percent.replace(',', '.')) / 100;
                if (!Number.isFinite(factor) || factor <= 0) return;
                onSelected((_row, value) => {
                  const dinars = asDinars(value.price);
                  return dinars === null
                    ? {}
                    : { price: (Math.max(1, Math.round(dinars * factor * 100)) / 100).toFixed(2) };
                });
              }}
            >
              {lang(locale, 'Changer le prix de', 'تغيير السعر بـ', 'Change price by')}
            </button>
            <input
              aria-label={lang(locale, 'Pourcentage', 'النسبة المئوية', 'Percentage')}
              value={percent}
              onChange={(event) => setPercent(event.target.value)}
              inputMode="decimal"
              maxLength={6}
              dir="ltr"
            />
            <span aria-hidden="true">%</span>
          </span>
          <button type="button" className="link-button" onClick={() => setSelected(new Set())}>
            {lang(locale, 'Tout désélectionner', 'إلغاء التحديد', 'Clear selection')}
          </button>
        </div>
      )}
      <div className="table-scroll">
        <table className="data-table offer-table">
          <thead>
            <tr>
              <th className="pick">
                <input
                  type="checkbox"
                  aria-label={lang(locale, 'Tout sélectionner', 'تحديد الكل', 'Select all')}
                  checked={allSelected}
                  disabled={editable.length === 0}
                  onChange={() =>
                    setSelected(allSelected ? new Set() : new Set(editable.map((row) => row.id)))
                  }
                />
              </th>
              <th>{lang(locale, 'Produit / variante', 'المنتج / الخيار', 'Product / variant')}</th>
              <th>{lang(locale, 'Statut', 'الحالة', 'Status')}</th>
              <th className="num">{lang(locale, 'Prix (DA)', 'السعر (دج)', 'Price (DA)')}</th>
              <th className="num">{t.stock}</th>
              <th className="num offer-handling">{t.handling}</th>
              <th className="end">
                <span className="sr-only">{lang(locale, 'Actions', 'إجراءات', 'Actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const value = valueOf(row);
              const stock = asStock(value.stock);
              const dirty =
                row.editable &&
                (value.price.trim() !== row.price || value.stock.trim() !== String(row.stock));
              const problem = failed.get(row.id);
              return (
                <tr
                  key={row.id}
                  className={`offer-row${dirty ? ' is-dirty' : ''}${problem ? ' is-failed' : ''}`}
                >
                  <td className="pick">
                    {row.editable && (
                      <input
                        type="checkbox"
                        aria-label={`${lang(locale, 'Sélectionner', 'تحديد', 'Select')} ${row.title}`}
                        checked={selected.has(row.id)}
                        onChange={() => toggle(row.id)}
                      />
                    )}
                  </td>
                  <td className="offer-cell">
                    <div className="offer-product">
                      {row.imageUrl ? (
                        <Image
                          className="product-thumbnail"
                          src={row.imageUrl}
                          alt=""
                          width={48}
                          height={48}
                        />
                      ) : (
                        <span className="product-marker" aria-hidden="true">
                          <Package size={20} />
                        </span>
                      )}
                      <span className="offer-product__copy">
                        <Link href={href(`/offers/${row.id}`, locale)}>
                          <strong>{row.title}</strong>
                        </Link>
                        {row.detail && <small>{row.detail}</small>}
                        {row.notes.map((note) => (
                          <small key={note} className="offer-note">
                            {note}
                          </small>
                        ))}
                        {problem && (
                          <small className="reject-reason" role="alert">
                            {reason(problem)}
                          </small>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="offer-status-cell">
                    <span
                      className={`badge ${row.status === 'APPROVED' ? (row.stock === 0 ? '' : 'approved') : row.status === 'REJECTED' || row.status === 'SUSPENDED' ? 'badge--bad' : 'badge--wait'}`}
                    >
                      {row.status === 'APPROVED' && row.stock === 0
                        ? lang(locale, 'Rupture', 'نفد', 'Out of stock')
                        : t[row.status]}
                    </span>
                  </td>
                  {row.editable ? (
                    <>
                      <td
                        className="num"
                        data-label={lang(locale, 'Prix (DA)', 'السعر (دج)', 'Price (DA)')}
                      >
                        <input type="hidden" name="offer" value={row.id} />
                        <input type="hidden" name={`version-${row.id}`} value={row.version} />
                        <input type="hidden" name={`was-price-${row.id}`} value={row.price} />
                        <input type="hidden" name={`was-stock-${row.id}`} value={row.stock} />
                        <input
                          className="offer-input"
                          name={`price-${row.id}`}
                          aria-label={`${lang(locale, 'Prix (DA)', 'السعر (دج)', 'Price (DA)')} · ${row.title}`}
                          value={value.price}
                          onChange={(event) => set(row, { price: event.target.value })}
                          inputMode="decimal"
                          required
                          maxLength={14}
                          dir="ltr"
                        />
                      </td>
                      <td className="num" data-label={t.stock}>
                        <span className="stepper">
                          <button
                            type="button"
                            disabled={pending || stock === null || stock === 0}
                            aria-label={`${lang(locale, 'Retirer un', 'إنقاص واحد', 'One less')} · ${row.title}`}
                            onClick={() =>
                              stock !== null && set(row, { stock: String(Math.max(0, stock - 1)) })
                            }
                          >
                            <Minus aria-hidden="true" size={14} weight="bold" />
                          </button>
                          <input
                            className="offer-input"
                            name={`stock-${row.id}`}
                            aria-label={`${t.stock} · ${row.title}`}
                            value={value.stock}
                            onChange={(event) => set(row, { stock: event.target.value })}
                            inputMode="numeric"
                            required
                            maxLength={7}
                            dir="ltr"
                          />
                          <button
                            type="button"
                            disabled={pending || stock === null || stock === 1_000_000}
                            aria-label={`${lang(locale, 'Ajouter un', 'زيادة واحد', 'One more')} · ${row.title}`}
                            onClick={() =>
                              stock !== null &&
                              set(row, { stock: String(Math.min(1_000_000, stock + 1)) })
                            }
                          >
                            <Plus aria-hidden="true" size={14} weight="bold" />
                          </button>
                        </span>
                        {stock !== null && stock > 0 && stock <= LOW_STOCK && (
                          <small className="stock-low">
                            {lang(locale, 'Stock faible', 'مخزون منخفض', 'Low stock')}
                          </small>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td
                        className="num strong"
                        data-label={lang(locale, 'Prix (DA)', 'السعر (دج)', 'Price (DA)')}
                      >
                        {row.priceLabel}
                      </td>
                      <td className="num strong" data-label={t.stock}>
                        {row.stock}
                      </td>
                    </>
                  )}
                  <td className="num offer-handling" data-label={t.handling}>
                    {row.handling}
                  </td>
                  <td className="end">
                    <details className="row-menu">
                      <summary
                        aria-label={`${lang(locale, 'Plus d’actions', 'إجراءات أخرى', 'More actions')} · ${row.title}`}
                      >
                        <DotsThree aria-hidden="true" size={20} weight="bold" />
                      </summary>
                      <div className="row-menu__list">
                        <Link href={href(`/offers/${row.id}`, locale)}>
                          {row.editable ? t.editOffer : lang(locale, 'Corriger', 'تصحيح', 'Fix')}
                        </Link>
                        {row.status === 'APPROVED' && (
                          <Link href={`${href('/promotions', locale)}&ids=${row.id}`}>
                            {lang(locale, 'Mettre en promo', 'وضع تخفيض', 'Put on sale')}
                          </Link>
                        )}
                        <Link href={`${href('/offers/new', locale)}&productId=${row.productId}`}>
                          {lang(
                            locale,
                            'Ajouter une variante (taille, couleur)',
                            'إضافة خيار (مقاس، لون)',
                            'Add a variant (size, colour)',
                          )}
                        </Link>
                      </div>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {changed.length > 0 && (
        <div className="offer-savebar" role="region" aria-label={changes(changed.length)}>
          <span>{changes(changed.length)}</span>
          <button type="button" className="link-button" onClick={() => setValues({})}>
            {lang(locale, 'Annuler', 'إلغاء', 'Undo')}
          </button>
          <SaveButton
            className="button"
            locale={locale}
            pending={pending}
            result={state}
            ok={false}
            fresh
          >
            {pending ? t.submitting : lang(locale, 'Enregistrer', 'حفظ', 'Save')}
          </SaveButton>
        </div>
      )}
    </form>
  );
}
