import { useState } from 'react';

import { DayField } from '@/components/day-field';
import { OptionChips } from '@/components/option-chips';
import { Text } from '@/components/text';
import { Button, Card, Field, Notice, SwitchRow, text } from '@/components/ui';
import { EXPENSE_CATEGORIES, EXPENSE_LABELS } from '@/lib/accounts';
import { errorCode } from '@/lib/api';
import { algiersDay } from '@/lib/promotion';
import { parseDinars } from '@/lib/collections';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { ExpenseCategory } from '@/lib/types';

/** One expense in three taps: what for, how much, and whether it comes back every month. */
export function ExpenseForm({
  start,
  onDone,
  onCancel,
}: {
  readonly start: ExpenseCategory | null;
  readonly onDone: () => unknown;
  readonly onCancel: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const today = algiersDay(new Date().toISOString());
  const [category, setCategory] = useState<ExpenseCategory | null>(start);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(today);
  const [monthly, setMonthly] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const amountMinor = parseDinars(amount);
  const ready = category !== null && amountMinor !== null && amountMinor > 0;

  async function save() {
    if (!ready) return;
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/accounts/expenses', {
        body: {
          category,
          amountMinor,
          spentOn: day,
          monthly,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      await onDone();
    } catch (error) {
      setFailure(errorCode(error));
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>
        {say(locale, ['Nouvelle dépense', 'مصروف جديد', 'New expense'])}
      </Text>
      <OptionChips
        variants={EXPENSE_CATEGORIES.map((id) => ({ id, label: say(locale, EXPENSE_LABELS[id]) }))}
        selected={category}
        onSelect={(id) => setCategory(id as ExpenseCategory)}
      />
      <Field
        label={say(locale, ['Montant (DA)', 'المبلغ (دج)', 'Amount (DA)'])}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <DayField
        label={say(locale, ['Jour', 'اليوم', 'Day'])}
        value={day}
        max={today}
        onChange={setDay}
      />
      <SwitchRow
        value={monthly}
        label={say(locale, [
          'Chaque mois (loyer, salaire…)',
          'كل شهر (إيجار، أجر…)',
          'Every month (rent, salary…)',
        ])}
        onToggle={() => setMonthly((now) => !now)}
      />
      <Field
        label={say(locale, ['Note (facultative)', 'ملاحظة (اختيارية)', 'Note (optional)'])}
        value={note}
        onChangeText={setNote}
        maxLength={200}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      <Button
        label={say(locale, ['Ajouter la dépense', 'إضافة المصروف', 'Add the expense'])}
        busy={busy}
        disabled={!ready}
        why={
          ready
            ? null
            : category === null
              ? say(locale, ['Choisissez le type.', 'اختر النوع.', 'Choose the type.'])
              : say(locale, ['Écrivez le montant.', 'اكتب المبلغ.', 'Enter the amount.'])
        }
        onPress={() => void save()}
      />
      <Button label={t.common.cancel} variant="secondary" onPress={onCancel} />
    </Card>
  );
}
