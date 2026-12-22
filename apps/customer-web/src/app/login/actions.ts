'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  AuthApiError,
  loginCustomer,
  registerCustomer,
  registerGuest,
  requestPasswordReset,
  resendVerification,
  resetPassword,
} from '@/lib/auth-client';
import type { AuthError } from '@/lib/auth-copy';
import { clientIp, keepCustomerSession } from '@/lib/customer-session';
import { mergeGuestCart } from '@/lib/guest-cart';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { localizedHref, resolveLocale } from '@/lib/i18n';

export interface AuthActionState {
  readonly error?: AuthError;
  readonly done?: boolean;
}

const SAFE_NEXT = /^\/(?:cart|checkout|orders|support|notifications|contact)(?:\/[A-Za-z0-9-]*)*$/;

function fields(form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const locale = resolveLocale(form.get('lang'));
  const rawNext = String(form.get('next') ?? '');
  const next = SAFE_NEXT.test(rawNext) ? rawNext : '/cart';
  return { email, password, locale, next } as const;
}

async function trusted() {
  const h = await headers();
  return customerTrustedOrigin(process.env, h.get('origin'), h.get('host'));
}

async function startSession(email: string, password: string) {
  await keepSession(await loginCustomer(email, password, await clientIp()));
}

/** Signs in and brings along what the visitor put in the cart while signed out. */
async function keepSession(session: { accessToken: string; expiresAt: string }) {
  const token = await keepCustomerSession(session);
  await mergeGuestCart(token).catch(() => undefined);
}

function failure(error: unknown): AuthActionState {
  return { error: error instanceof AuthApiError ? error.code : 'unavailable' };
}

export async function loginAction(_state: AuthActionState, form: FormData) {
  if (!(await trusted())) return { error: 'csrf' } satisfies AuthActionState;
  const input = fields(form);
  if (!input.email || !input.password) return { error: 'format' } satisfies AuthActionState;
  try {
    await startSession(input.email, input.password);
  } catch (error) {
    return failure(error);
  }
  redirect(localizedHref(input.next, input.locale));
}

export async function registerAction(_state: AuthActionState, form: FormData) {
  if (!(await trusted())) return { error: 'csrf' } satisfies AuthActionState;
  const input = fields(form);
  if (!input.email || !input.password) return { error: 'format' } satisfies AuthActionState;
  if (form.get('acceptedTerms') !== 'on') return { error: 'terms' } satisfies AuthActionState;
  try {
    await registerCustomer(input.email, input.password, input.locale, await clientIp());
    await startSession(input.email, input.password);
  } catch (error) {
    return failure(error);
  }
  redirect(localizedHref(input.next, input.locale));
}

/** Buy without an account: only the email; the password is chosen later from the email link. */
export async function guestAction(_state: AuthActionState, form: FormData) {
  if (!(await trusted())) return { error: 'csrf' } satisfies AuthActionState;
  const input = fields(form);
  if (!input.email) return { error: 'format' } satisfies AuthActionState;
  try {
    await keepSession(await registerGuest(input.email, input.locale, await clientIp()));
  } catch (error) {
    return failure(error);
  }
  redirect(localizedHref(input.next, input.locale));
}

export async function forgotPasswordAction(_state: AuthActionState, form: FormData) {
  if (!(await trusted())) return { error: 'csrf' } satisfies AuthActionState;
  const { email, locale } = fields(form);
  if (!email) return { error: 'format' } satisfies AuthActionState;
  const h = await headers();
  const origin = process.env['CUSTOMER_WEB_ORIGIN'] ?? `http://${h.get('host') ?? ''}`;
  try {
    await requestPasswordReset(email, locale, origin, await clientIp());
  } catch (error) {
    return failure(error);
  }
  return { done: true } satisfies AuthActionState;
}

export async function resetPasswordAction(_state: AuthActionState, form: FormData) {
  if (!(await trusted())) return { error: 'csrf' } satisfies AuthActionState;
  const token = String(form.get('token') ?? '');
  const { password } = fields(form);
  if (!token || !password) return { error: 'format' } satisfies AuthActionState;
  try {
    await resetPassword(token, password, await clientIp());
  } catch (error) {
    return failure(error);
  }
  return { done: true } satisfies AuthActionState;
}

export async function resendVerificationAction(_state: AuthActionState, form: FormData) {
  if (!(await trusted())) return { error: 'csrf' } satisfies AuthActionState;
  const { email } = fields(form);
  if (!email) return { error: 'format' } satisfies AuthActionState;
  const h = await headers();
  const origin = process.env['CUSTOMER_WEB_ORIGIN'] ?? `http://${h.get('host') ?? ''}`;
  try {
    await resendVerification(email, origin, await clientIp());
  } catch (error) {
    return failure(error);
  }
  return { done: true } satisfies AuthActionState;
}
