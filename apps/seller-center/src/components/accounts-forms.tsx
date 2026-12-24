'use client';

import {
  EXPENSE_CATEGORIES,
  EXPENSE_LABELS,
  type Expense,
  type ExpenseCategory,
  type OfferCost,
} from '@atlas/contracts';
import { useActionState, useState } from 'react';
import { addExpenseAction, removeExpenseAction, saveCostsAction } from '@/app/accounts/actions';
import { SaveButton } from '@/components/save-button';
import { marginPercent } from '@/lib/accounts';
import { copy, lang, localized, money, withVariant, type Locale } from '@/lib/i18n';
import { keepFields } from '@/lib/keep-fields';
import { parseCost } from '@/lib/quick-edit';

const label = (category: ExpenseCategory, locale: Locale) =>
  lang(
    locale,
    EXPENSE_LABELS[category].fr,
    EXPENSE_LABELS[category].ar,
    EXPENSE_LABELS[category].en,
  );
const dinars = (minor: number | null) =>
  minor === null ? '' : String(minor % 100 === 0 ? minor / 100 : (minor / 100).toFixed(2));

/** « Prix d'achat »: one field per product, with what is left on each piece as it is typed. */
export function CostsForm({
  items,
  locale,
}: {
  readonly items: readonly OfferCost[];
  readonly locale: Locale;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [state, action, pending] = useActionState(saveCostsAction, {});
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  return (
    <form action={action} onSubmit={keepFields(action)} className="panel panel--pad costs-form">
      <ul className="plain-list">
        {items.map((item) => {
          const was = dinars(item.costMinor);
          const raw = typed[item.offerId] ?? was;
          const cost = parseCost(raw);
          const left = cost === undefined ? null : item.priceMinor - cost;
          return (
            <li key={item.offerId}>
              <label htmlFor={`cost-${item.offerId}`}>
                <strong>{withVariant(localized(item.title, locale), item.variantLabel)}</strong>
                <small className="muted">
                  {say('Prix de vente', 'سعر البيع', 'Selling price')} :{' '}
                  {money(item.priceMinor, locale)}
                </small>
              </label>
              <input type="hidden" name={`was-${item.offerId}`} value={was} />
              <input
                id={`cost-${item.offerId}`}
                name={`cost-${item.offerId}`}
                inputMode="decimal"
                pattern="[0-9 ]+([.,][0-9]{1,2})?"
                placeholder={say('Prix d’achat (DA)', 'سعر الشراء (دج)', 'Purchase price (DA)')}
                value={raw}
                onChange={(event) => setTyped({ ...typed, [item.offerId]: event.target.value })}
              />
              <span className={left !== null && left < 0 ? 'money-loss' : 'money-gain'}>
                {left === null
                  ? '—'
                  : `${money(left, locale)} (${marginPercent(left, item.priceMinor) ?? 0} %)`}
              </span>
            </li>
          );
        })}
      </ul>
      {state.error && (
        <p role="alert" className="notice error">
          {copy[locale][state.error]}
        </p>
      )}
      <SaveButton locale={locale} pending={pending} result={state} ok={state.saved !== undefined}>
        {say('Enregistrer', 'حفظ', 'Save')}
      </SaveButton>
    </form>
  );
}

/** One expense: what for, how much, and whether it comes back every month. */
export function AddExpense({
  locale,
  today,
  start,
}: {
  readonly locale: Locale;
  readonly today: string;
  /** Opened on this type (delivery paid for free-delivery orders). */
  readonly start?: ExpenseCategory | undefined;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [state, action, pending] = useActionState(addExpenseAction, {});
  return (
    <details className="tracking-edit" open={start !== undefined}>
      <summary>{say('+ Ajouter une dépense', '+ إضافة مصروف', '+ Add an expense')}</summary>
      <form key={state.saved ?? 0} action={action} className="order-reject-form">
        <label htmlFor="expense-category">{say('Type', 'النوع', 'Type')}</label>
        <select id="expense-category" name="category" defaultValue={start ?? 'ADS'}>
          {EXPENSE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {label(category, locale)}
            </option>
          ))}
        </select>
        <label htmlFor="expense-amount">{say('Montant (DA)', 'المبلغ (دج)', 'Amount (DA)')}</label>
        <input
          id="expense-amount"
          name="amount"
          inputMode="decimal"
          required
          pattern="[0-9 ]+([.,][0-9]{1,2})?"
        />
        <label htmlFor="expense-day">{say('Jour', 'اليوم', 'Day')}</label>
        <input
          id="expense-day"
          type="date"
          name="spentOn"
          max={today}
          defaultValue={today}
          required
        />
        <label className="check-line">
          <input type="checkbox" name="monthly" value="yes" />
          {say(
            'Chaque mois (loyer, salaire…)',
            'كل شهر (إيجار، أجر…)',
            'Every month (rent, salary…)',
          )}
        </label>
        <label htmlFor="expense-note">
          {say('Note (facultative)', 'ملاحظة (اختيارية)', 'Note (optional)')}
        </label>
        <input id="expense-note" name="note" maxLength={200} />
        <button className="button" type="submit" disabled={pending}>
          {say('Ajouter la dépense', 'إضافة المصروف', 'Add the expense')}
        </button>
        {state.error && (
          <p role="alert" className="notice error">
            {copy[locale][state.error]}
          </p>
        )}
      </form>
    </details>
  );
}

export function ExpenseRow({
  item,
  day,
  locale,
}: {
  readonly item: Expense;
  readonly day: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(removeExpenseAction, {});
  const name = label(item.category, locale);
  return (
    <li>
      <span>
        {name}
        <small className="muted">
          {item.monthly ? lang(locale, 'Chaque mois', 'كل شهر', 'Every month') : day}
          {item.note ? ` · ${item.note}` : ''}
        </small>
      </span>
      <strong>{money(item.amountMinor, locale)}</strong>
      <form action={action}>
        <input type="hidden" name="id" value={item.id} />
        <button
          className="button secondary small"
          type="submit"
          disabled={pending}
          aria-label={`${item.monthly ? lang(locale, 'Arrêter', 'إيقاف', 'Stop') : lang(locale, 'Supprimer', 'حذف', 'Delete')}, ${name}`}
        >
          {state.error
            ? lang(locale, 'Réessayer', 'أعد المحاولة', 'Try again')
            : item.monthly
              ? lang(locale, 'Arrêter', 'إيقاف', 'Stop')
              : lang(locale, 'Supprimer', 'حذف', 'Delete')}
        </button>
      </form>
    </li>
  );
}
