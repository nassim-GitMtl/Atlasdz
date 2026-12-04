import type { CreditEntry } from '@atlas/contracts';
import { intlLocale, lang, money, type Locale } from '@/lib/i18n';

const REASON = {
  GOODWILL: ['Geste commercial', 'بادرة تجارية', 'Goodwill'],
  CORRECTION: ['Correction d’une erreur', 'تصحيح خطأ', 'Correcting a mistake'],
  REFUND: ['Remboursement', 'استرداد', 'Refund'],
  OTHER: ['Autre', 'آخر', 'Other'],
} as const;

/** What happened to a seller's ad credit, newest first, with the balance after each change. */
export function CreditHistory({
  entries,
  locale,
}: {
  readonly entries: readonly CreditEntry[];
  readonly locale: Locale;
}) {
  if (entries.length === 0)
    return (
      <p className="muted">
        {lang(locale, 'Aucun mouvement pour l’instant.', 'لا حركة بعد.', 'No movement yet.')}
      </p>
    );
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(intlLocale(locale), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  return (
    // Scrolls sideways on phones: reachable by keyboard, with a name.
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={lang(locale, 'Historique du crédit', 'سجل الرصيد', 'Credit history')}
    >
      <table className="data-table credit-history">
        <thead>
          <tr>
            <th scope="col">{lang(locale, 'Date', 'التاريخ', 'Date')}</th>
            <th scope="col">{lang(locale, 'Opération', 'العملية', 'Operation')}</th>
            <th scope="col" className="num">
              {lang(locale, 'Montant', 'المبلغ', 'Amount')}
            </th>
            <th scope="col" className="num">
              {lang(locale, 'Solde après', 'الرصيد بعد', 'Balance after')}
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={`${e.at}-${i}`}>
              <td>{day(e.at)}</td>
              <td>
                <strong>
                  {e.kind === 'TOPUP'
                    ? lang(
                        locale,
                        `Versement ${e.method ?? ''} confirmé`,
                        `دفعة ${e.method ?? ''} مؤكدة`,
                        `${e.method ?? ''} payment confirmed`,
                      )
                    : e.kind === 'BILL'
                      ? lang(
                          locale,
                          'Relevé payé avec le crédit',
                          'كشف دُفع بالرصيد',
                          'Statement paid with credit',
                        )
                      : `${lang(locale, 'Ajustement', 'تعديل', 'Adjustment')} · ${e.reason ? lang(locale, REASON[e.reason][0], REASON[e.reason][1], REASON[e.reason][2]) : ''}`}
                </strong>
                {(e.note ?? e.reference) && <small>{e.note ?? e.reference}</small>}
              </td>
              <td className={`num strong ${e.amountMinor >= 0 ? 'credit-plus' : 'credit-minus'}`}>
                {e.amountMinor >= 0 ? '+' : '−'}
                {money(Math.abs(e.amountMinor), locale)}
              </td>
              <td className="num">{money(e.afterMinor, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
