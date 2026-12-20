'use server';

import { setCartReminders, setDeals, setWhatsApp } from '@/lib/orders-api';
import { resolveLocale } from '@/lib/i18n';
import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  AccountApiError,
  changePassword,
  completeAccount,
  confirmPhone,
  deleteAccount,
  startPhone,
} from '@/lib/account-api';
import { CUSTOMER_COOKIE, customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';

export interface AccountState {
  readonly error?:
    | 'auth'
    | 'passwordError'
    | 'openOrders'
    | 'phoneInvalid'
    | 'codeInvalid'
    | 'limited'
    | 'unavailable'
    | 'csrf'
    | 'weak'
    | 'same'
    | 'mismatch'
    | 'taken'
    | 'invalid'
    | 'terms';
  readonly step?: 'code' | 'done';
  readonly phone?: string;
}

async function guard(): Promise<string | AccountState> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  return (await customerToken()) ?? { error: 'auth' };
}
function failure(error: unknown): AccountState {
  if (!(error instanceof AccountApiError)) return { error: 'unavailable' };
  return { error: error.code === 'password' ? 'passwordError' : error.code };
}

/** « Finaliser mon compte » (owner, 2026-12-18): the guest keeps its account and orders. */
export async function completeAccountAction(
  _state: AccountState,
  form: FormData,
): Promise<AccountState> {
  const token = await guard();
  if (typeof token !== 'string') return token;
  if (form.get('acceptedTerms') !== 'on') return { error: 'terms' };
  const password = String(form.get('password') ?? '');
  if (password !== String(form.get('confirm') ?? '')) return { error: 'mismatch' };
  const email = String(form.get('email') ?? '').trim();
  const phone = String(form.get('phone') ?? '').trim();
  const origin = process.env['CUSTOMER_WEB_ORIGIN'];
  try {
    await completeAccount(token, {
      password,
      ...(email ? { email } : {}),
      ...(phone ? { phone } : {}),
      ...(origin ? { origin } : {}),
    });
  } catch (error) {
    return failure(error);
  }
  revalidatePath('/account');
  return { step: 'done' };
}

export async function phoneAction(state: AccountState, form: FormData): Promise<AccountState> {
  const token = await guard();
  if (typeof token !== 'string') return token;
  const phone = String(form.get('phone') ?? '').trim();
  const code = String(form.get('code') ?? '').trim();
  try {
    if (state.step === 'code' && code) {
      await confirmPhone(token, phone, code);
      revalidatePath('/account');
      return { step: 'done' };
    }
    await startPhone(token, phone, resolveLocale(form.get('lang')));
    return { step: 'code', phone };
  } catch (error) {
    return { ...state, ...failure(error) };
  }
}

export async function deleteAccountAction(
  _state: AccountState,
  form: FormData,
): Promise<AccountState> {
  const token = await guard();
  if (typeof token !== 'string') return token;
  try {
    await deleteAccount(token, String(form.get('password') ?? ''));
  } catch (error) {
    return failure(error);
  }
  (await cookies()).delete(CUSTOMER_COOKIE);
  return { step: 'done' };
}

export async function changePasswordAction(
  _state: AccountState,
  form: FormData,
): Promise<AccountState> {
  const token = await guard();
  if (typeof token !== 'string') return token;
  const next = String(form.get('password') ?? '');
  if (next !== String(form.get('confirm') ?? '')) return { error: 'mismatch' };
  try {
    await changePassword(token, String(form.get('current') ?? ''), next);
  } catch (error) {
    return failure(error);
  }
  return { step: 'done' };
}

/** Cart reminders on or off (owner, 2026-12-18). */
export async function cartReminderAction(
  _state: { error?: boolean; saved?: boolean },
  form: FormData,
): Promise<{ error?: boolean; saved?: boolean }> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  if (!token) return { error: true };
  try {
    await setCartReminders(token, form.get('enabled') === 'yes');
  } catch {
    return { error: true };
  }
  revalidatePath('/account');
  return { saved: true };
}

/** Deals list on or off (owner, 2026-12-20), from the account or the order-confirmed page. */
export async function dealsAction(
  _state: { error?: boolean; saved?: boolean },
  form: FormData,
): Promise<{ error?: boolean; saved?: boolean }> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  if (!token) return { error: true };
  try {
    await setDeals(
      token,
      form.get('enabled') === 'yes',
      form.get('source') === 'ORDER' ? 'ORDER' : 'ACCOUNT',
    );
  } catch {
    return { error: true };
  }
  revalidatePath('/account');
  return { saved: true };
}

/** WhatsApp updates on or off (owner, 2026-12-10). */
export async function whatsAppAction(
  _state: { error?: boolean; saved?: boolean },
  form: FormData,
): Promise<{ error?: boolean; saved?: boolean }> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  if (!token) return { error: true };
  try {
    await setWhatsApp(token, form.get('optedIn') === 'yes');
  } catch {
    return { error: true };
  }
  revalidatePath('/account');
  return { saved: true };
}
