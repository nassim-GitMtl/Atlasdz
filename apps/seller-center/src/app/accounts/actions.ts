'use server';
import { AddExpenseInputSchema, SaveCostsInputSchema, UuidSchema } from '@atlas/contracts';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import type { ActionState } from '@/app/actions';
import { addExpense, removeExpense, saveOfferCosts, SellerApiError } from '@/lib/api';
import { parseCost } from '@/lib/quick-edit';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface AccountsState extends ActionState {
  readonly saved?: number;
}

async function run(work: (token: string) => Promise<unknown>): Promise<AccountsState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  try {
    await work(token);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/accounts', 'layout');
  return { saved: Date.now() };
}

/** Purchase prices: only the changed ones are sent (`was-…` holds the price loaded). */
export async function saveCostsAction(
  _state: AccountsState,
  form: FormData,
): Promise<AccountsState> {
  const items: { offerId: string; costMinor: number | null }[] = [];
  for (const [name, value] of form.entries()) {
    if (!name.startsWith('cost-')) continue;
    const offerId = name.slice(5);
    const text = String(value).trim();
    if (text === String(form.get(`was-${offerId}`) ?? '')) continue;
    const costMinor = text === '' ? null : parseCost(text);
    if (costMinor === undefined) return { error: 'invalid' };
    items.push({ offerId, costMinor });
  }
  if (items.length === 0) return { saved: Date.now() };
  const input = SaveCostsInputSchema.safeParse({ items });
  if (!input.success) return { error: 'invalid' };
  return run((token) => saveOfferCosts(token, input.data));
}

export async function addExpenseAction(
  _state: AccountsState,
  form: FormData,
): Promise<AccountsState> {
  const note = String(form.get('note') ?? '').trim();
  const input = AddExpenseInputSchema.safeParse({
    category: form.get('category'),
    amountMinor: parseCost(String(form.get('amount') ?? '')),
    spentOn: form.get('spentOn'),
    monthly: form.get('monthly') === 'yes',
    ...(note ? { note } : {}),
  });
  if (!input.success) return { error: 'invalid' };
  return run((token) => addExpense(token, input.data));
}

export async function removeExpenseAction(
  _state: AccountsState,
  form: FormData,
): Promise<AccountsState> {
  const id = UuidSchema.safeParse(form.get('id'));
  if (!id.success) return { error: 'invalid' };
  return run((token) => removeExpense(token, id.data));
}
