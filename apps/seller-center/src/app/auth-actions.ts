'use server';

import {
  shopPhone,
  socialHandle,
  SOCIAL_NETWORKS,
  UuidSchema,
  type SellerSocials,
  type SocialNetwork,
} from '@atlas/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  AuthApiError,
  changePassword,
  inviteTeamMember,
  removeTeamMember,
  forwardedClientIp,
  login,
  registerSeller,
  requestPasswordReset,
  resetPassword,
  reviewSeller,
  removeProductPhoto,
  changeGalleryPhoto,
  removeProposalPhoto,
  setSellerHoliday,
  setSellerWhatsapp,
  setSellerSocials,
  setSellerPhones,
  setSellerLegal,
  uploadProductPhoto,
} from '@/lib/auth';
import { autoApproveProduct } from '@/lib/api';
import type { AuthError } from '@/lib/auth-copy';
import { href, localeFrom } from '@/lib/i18n';
import { legalDraft, legalFromForm, type LegalDraft } from '@/lib/legal';
import { sellerLegalRequired } from '@/lib/seller-legal';
import { trustedMutationOrigin } from '@/lib/security';
import { whatsappNumber } from '@/lib/whatsapp';
import { staffIsAdministrator } from '@/lib/admin';
import {
  accessToken,
  ADMIN_COOKIE,
  KIND_COOKIE,
  OTHER_SPACE_COOKIE,
  SESSION_COOKIE,
} from '@/lib/session';

type WorkSpace = 'seller_user' | 'staff';
export interface LoginState {
  readonly error?: AuthError;
  readonly step?: 'password' | 'code' | 'enroll' | 'space';
  readonly secret?: string;
  readonly otpauthUri?: string;
  /** The space being signed in to (kept through the code steps). */
  readonly space?: WorkSpace;
  /** This account's Seller Center spaces, when it has both. */
  readonly spaces?: readonly WorkSpace[];
}
export interface RegisterState {
  readonly error?: AuthError;
  readonly done?: boolean;
  /** What was typed (never the password), shown again after a refusal. */
  readonly values?: {
    readonly storeName: string;
    readonly email: string;
    readonly phone?: string;
  };
}
export interface ReviewState {
  readonly error?:
    | 'invalid'
    | 'checks'
    | 'legal'
    | 'unauthorized'
    | 'forbidden'
    | 'conflict'
    | 'unavailable'
    | 'csrf';
}

async function validOrigin(): Promise<boolean> {
  const h = await headers();
  return trustedMutationOrigin(process.env, h.get('origin'), h.get('host'));
}

const str = (form: FormData, key: string) => String(form.get(key) ?? '');

function authFailure(error: unknown): AuthError {
  if (!(error instanceof AuthApiError)) return 'unavailable';
  const code = error.code;
  return code === 'unauthorized' || code === 'forbidden' || code === 'conflict' ? 'invalid' : code;
}

export async function sellerLoginAction(state: LoginState, form: FormData): Promise<LoginState> {
  if (!(await validOrigin())) return { ...state, error: 'csrf' };
  const locale = localeFrom(str(form, 'lang'));
  const email = str(form, 'email').trim();
  const password = str(form, 'password');
  const code = str(form, 'code').replace(/\s+/g, '');
  if (!email || !password || (code !== '' && !/^[0-9]{6}$/.test(code))) {
    return { ...state, error: 'format' };
  }
  const asked = str(form, 'space');
  let space: WorkSpace | undefined =
    asked === 'staff' || asked === 'seller_user' ? asked : undefined;
  let destination: string;
  try {
    const ip = forwardedClientIp((await headers()).get('x-forwarded-for'));
    let result = await login(email, password, code || undefined, ip, space);
    if (result.status === 'SPACE_REQUIRED') {
      // The shop is the customer space: here only the seller and staff spaces count.
      const spaces = result.spaces.filter(
        (s): s is WorkSpace => s === 'staff' || s === 'seller_user',
      );
      if (spaces.length === 0) return { error: 'customer' };
      if (spaces.length > 1) return { step: 'space', spaces };
      space = spaces[0];
      result = await login(email, password, code || undefined, ip, space);
    }
    if (result.status === 'SPACE_UNAVAILABLE' || result.status === 'SPACE_REQUIRED')
      return { error: 'space' };
    if (result.status === 'MFA_REQUIRED') return { step: 'code', ...(space ? { space } : {}) };
    if (result.status === 'MFA_ENROLLMENT_REQUIRED') {
      return {
        step: 'enroll',
        secret: result.secret,
        otpauthUri: result.otpauthUri,
        ...(space ? { space } : {}),
      };
    }
    if (result.actorType === 'customer') return { error: 'customer' };
    const expires = new Date(result.expiresAt);
    if (expires.getTime() <= Date.now()) return { ...state, error: 'unavailable' };
    const options = {
      httpOnly: true,
      secure: (process.env['SELLER_WEB_ORIGIN'] ?? '').startsWith('https:'),
      sameSite: 'lax',
      path: '/',
      expires,
    } as const;
    const jar = await cookies();
    jar.set(SESSION_COOKIE, result.accessToken, options);
    jar.set(KIND_COOKIE, result.actorType === 'staff' ? 'staff' : 'seller', options);
    if (result.actorType === 'staff' && (await staffIsAdministrator(result.accessToken)))
      jar.set(ADMIN_COOKIE, '1', options);
    else jar.delete(ADMIN_COOKIE);
    // An account with both spaces gets a switch in the menu (display only).
    const other = result.actorType === 'staff' ? 'seller_user' : 'staff';
    if (result.spaces?.includes(other)) jar.set(OTHER_SPACE_COOKIE, other, options);
    else jar.delete(OTHER_SPACE_COOKIE);
    destination = result.actorType === 'staff' ? '/moderation/sellers' : '/account';
  } catch (error) {
    return { ...state, error: authFailure(error) };
  }
  redirect(href(destination, locale));
}

export async function sellerRegisterAction(
  _state: RegisterState,
  form: FormData,
): Promise<RegisterState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const locale = localeFrom(str(form, 'lang'));
  const input = {
    email: str(form, 'email').trim(),
    password: str(form, 'password'),
    locale,
    storeName: str(form, 'storeName').trim(),
    // A phone to reach the shop, required at sign-up (owner, 2026-12-12).
    phone: str(form, 'phone').trim(),
  };
  const values = { storeName: input.storeName, email: input.email, phone: input.phone };
  if (Object.values(input).some((value) => value === '')) return { error: 'format', values };
  if (shopPhone(input.phone) === null) return { error: 'phone', values };
  try {
    await registerSeller(input, forwardedClientIp((await headers()).get('x-forwarded-for')));
  } catch (error) {
    return { error: authFailure(error), values };
  }
  redirect(`${href('/login', locale)}&registered=1`);
}

export async function reviewSellerAction(
  _state: ReviewState,
  form: FormData,
): Promise<ReviewState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const sellerId = UuidSchema.safeParse(form.get('sellerId'));
  const decision = form.get('decision');
  const reason = str(form, 'reason').trim();
  if (
    !sellerId.success ||
    (decision !== 'APPROVE' && decision !== 'REJECT') ||
    (decision === 'REJECT' && (reason.length < 1 || reason.length > 1000))
  ) {
    return { error: 'invalid' };
  }
  // Approval: staff confirm they saw the register extract and the NIF document.
  if (
    decision === 'APPROVE' &&
    sellerLegalRequired() &&
    (form.get('checkRegister') !== 'yes' || form.get('checkTaxId') !== 'yes')
  )
    return { error: 'checks' };
  try {
    await reviewSeller(token, sellerId.data, decision, decision === 'REJECT' ? reason : undefined);
  } catch (error) {
    const code = error instanceof AuthApiError ? error.code : 'unavailable';
    return {
      error:
        code === 'format' && decision === 'APPROVE'
          ? 'legal'
          : code === 'unauthorized' || code === 'forbidden' || code === 'conflict'
            ? code
            : 'unavailable',
    };
  }
  revalidatePath('/moderation/sellers');
  redirect(`${href('/moderation/sellers', localeFrom(str(form, 'lang')))}&reviewed=1`);
}

export async function forgotPasswordAction(
  _state: RegisterState,
  form: FormData,
): Promise<RegisterState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const email = str(form, 'email').trim();
  if (!email) return { error: 'format' };
  const h = await headers();
  const origin = process.env['SELLER_WEB_ORIGIN'] ?? `http://${h.get('host') ?? ''}`;
  try {
    await requestPasswordReset(
      email,
      localeFrom(str(form, 'lang')),
      origin,
      forwardedClientIp(h.get('x-forwarded-for')),
    );
  } catch (error) {
    return { error: authFailure(error) };
  }
  return { done: true };
}

export async function resetPasswordAction(
  _state: RegisterState,
  form: FormData,
): Promise<RegisterState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = str(form, 'token');
  const password = str(form, 'password');
  if (!token || !password) return { error: 'format' };
  try {
    await resetPassword(
      token,
      password,
      forwardedClientIp((await headers()).get('x-forwarded-for')),
    );
  } catch (error) {
    return { error: authFailure(error) };
  }
  return { done: true };
}

export interface PhotoState {
  readonly error?: 'invalid' | 'forbidden' | 'full' | 'unavailable' | 'csrf' | 'unauthorized';
  readonly done?: boolean;
}

export interface TeamState {
  readonly error?:
    'invalid' | 'exists' | 'full' | 'forbidden' | 'csrf' | 'unauthorized' | 'unavailable';
  readonly done?: 'invited' | 'removed';
  readonly email?: string;
}

/** The owner invites a team member by email (a set-password link is emailed) or removes one. */
export async function teamAction(_state: TeamState, form: FormData): Promise<TeamState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const remove = UuidSchema.safeParse(form.get('remove'));
  const email = String(form.get('email') ?? '').trim();
  try {
    if (remove.success) {
      await removeTeamMember(token, remove.data);
      revalidatePath('/team');
      return { done: 'removed' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254)
      return { error: 'invalid', email };
    await inviteTeamMember(token, email, localeFrom(str(form, 'lang')));
  } catch (error) {
    const code = error instanceof AuthApiError ? error.code : 'unavailable';
    if (code === 'exists') return { error: 'exists', email };
    if (code === 'format') return { error: 'full', email };
    if (code === 'forbidden') return { error: 'forbidden', email };
    if (code === 'unauthorized') return { error: 'unauthorized', email };
    return { error: 'unavailable', email };
  }
  revalidatePath('/team');
  return { done: 'invited' };
}

export async function uploadPhotoAction(_state: PhotoState, form: FormData): Promise<PhotoState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const productId = UuidSchema.safeParse(form.get('productId'));
  const file = form.get('photo');
  if (
    !productId.success ||
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > 5 * 1024 * 1024 ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  )
    return { error: 'invalid' };
  const target = form.get('target');
  const result = await uploadProductPhoto(
    token,
    productId.data,
    await file.arrayBuffer(),
    file.type,
    target === 'gallery' ? 'gallery' : target === 'proposal' ? 'proposal' : 'image',
  );
  if (result !== 'ok') return { error: result };
  // A photo added to a waiting proposal may complete it for automatic approval.
  if (target === 'proposal') await autoApproveProduct(token, productId.data).catch(() => null);
  revalidatePath('/products');
  return { done: true };
}

/** Removes a photo from a proposal awaiting review. */
export async function proposalPhotoAction(_state: PhotoState, form: FormData): Promise<PhotoState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const submissionId = UuidSchema.safeParse(form.get('submissionId'));
  const mediaId = UuidSchema.safeParse(form.get('mediaId'));
  if (!submissionId.success || !mediaId.success) return { error: 'invalid' };
  if (!(await removeProposalPhoto(token, submissionId.data, mediaId.data)))
    return { error: 'forbidden' };
  revalidatePath('/products');
  return { done: true };
}

/** Removes an extra photo, or makes it the cover. */
export async function galleryPhotoAction(_state: PhotoState, form: FormData): Promise<PhotoState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const productId = UuidSchema.safeParse(form.get('productId'));
  const mediaId = UuidSchema.safeParse(form.get('mediaId'));
  const change = form.get('change');
  if (!productId.success || !mediaId.success || (change !== 'remove' && change !== 'cover'))
    return { error: 'invalid' };
  if (!(await changeGalleryPhoto(token, productId.data, mediaId.data, change)))
    return { error: 'forbidden' };
  revalidatePath('/products');
  return { done: true };
}

export async function removePhotoAction(_state: PhotoState, form: FormData): Promise<PhotoState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const productId = UuidSchema.safeParse(form.get('productId'));
  if (!productId.success) return { error: 'invalid' };
  if (!(await removeProductPhoto(token, productId.data))) return { error: 'forbidden' };
  revalidatePath('/products');
  return { done: true };
}

export interface HolidayState {
  readonly error?: 'invalid' | 'csrf' | 'unauthorized' | 'unavailable';
}

/**
 * Starts holiday mode until the end of the chosen day (Algiers time, at most 60 days ahead), or
 * reopens the shop now (`reopen`).
 */
export interface PasswordChangeState {
  readonly error?:
    'wrong' | 'weak' | 'same' | 'mismatch' | 'limited' | 'csrf' | 'unauthorized' | 'unavailable';
  readonly done?: boolean;
}

/** Sellers and staff change their password; other devices are signed out by the API. */
export async function changePasswordAction(
  _state: PasswordChangeState,
  form: FormData,
): Promise<PasswordChangeState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const current = String(form.get('current') ?? '');
  const next = String(form.get('password') ?? '');
  if (next !== String(form.get('confirm') ?? '')) return { error: 'mismatch' };
  if (next === current) return { error: 'same' };
  try {
    await changePassword(token, current, next);
  } catch (error) {
    const code = error instanceof AuthApiError ? error.code : 'unavailable';
    if (code === 'invalid') return { error: 'wrong' };
    if (code === 'weak' || code === 'limited' || code === 'unauthorized') return { error: code };
    return { error: 'unavailable' };
  }
  return { done: true };
}

export async function holidayAction(_state: HolidayState, form: FormData): Promise<HolidayState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  let until: string | null = null;
  if (form.get('reopen') !== '1') {
    const day = String(form.get('until') ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'invalid' };
    until = new Date(`${day}T23:59:00+01:00`).toISOString();
    if (Number.isNaN(Date.parse(until))) return { error: 'invalid' };
  }
  try {
    await setSellerHoliday(token, until);
  } catch {
    return { error: until === null ? 'unavailable' : 'invalid' };
  }
  revalidatePath('/account');
  revalidatePath('/offers');
  return {};
}

export interface PhonesState {
  readonly error?: 'invalid' | 'csrf' | 'unauthorized' | 'unavailable';
  readonly done?: boolean;
}

/** The shop's phones (owner, 2026-12-12): one required, a second optional. */
export async function phonesAction(_state: PhonesState, form: FormData): Promise<PhonesState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const phone1 = shopPhone(str(form, 'phone1'));
  const second = str(form, 'phone2').trim();
  const phone2 = second ? shopPhone(second) : null;
  if (!phone1 || (second && !phone2)) return { error: 'invalid' };
  try {
    await setSellerPhones(token, phone1, phone2);
  } catch {
    return { error: 'unavailable' };
  }
  revalidatePath('/account');
  revalidatePath('/');
  return { done: true };
}

export interface WhatsappState {
  readonly error?: 'invalid' | 'csrf' | 'unauthorized' | 'unavailable';
  readonly done?: boolean;
}

/** The shop's WhatsApp number customers write to (owner, 2026-12-11); empty removes it. */
export async function whatsappAction(
  _state: WhatsappState,
  form: FormData,
): Promise<WhatsappState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const raw = form.get('remove') === '1' ? '' : String(form.get('phone') ?? '').trim();
  let phone: string | null = null;
  if (raw) {
    phone = whatsappNumber(raw);
    if (!phone) return { error: 'invalid' };
  }
  try {
    await setSellerWhatsapp(token, phone);
  } catch {
    return { error: 'unavailable' };
  }
  revalidatePath('/account');
  return { done: true };
}

export interface SocialsState {
  readonly error?: 'invalid' | 'csrf' | 'unauthorized' | 'unavailable';
  /** The networks whose name was refused. */
  readonly refused?: readonly SocialNetwork[];
  readonly done?: boolean;
}

/** The shop's social accounts (owner, 2026-12-22): only filled ones show on its page. */
export async function socialsAction(_state: SocialsState, form: FormData): Promise<SocialsState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const socials: SellerSocials = { instagram: null, facebook: null, tiktok: null };
  const refused: SocialNetwork[] = [];
  for (const network of SOCIAL_NETWORKS) {
    const handle = socialHandle(network, String(form.get(network) ?? '').slice(0, 200));
    if (handle === undefined) refused.push(network);
    else socials[network] = handle;
  }
  if (refused.length) return { error: 'invalid', refused };
  try {
    await setSellerSocials(token, socials);
  } catch {
    return { error: 'unavailable' };
  }
  revalidatePath('/account');
  return { done: true };
}

export interface LegalState {
  readonly error?: 'invalid' | 'csrf' | 'unauthorized' | 'unavailable';
  readonly done?: boolean;
  readonly values?: LegalDraft;
}

/** The seller updates the legal identity shown to buyers. */
export async function legalAction(_state: LegalState, form: FormData): Promise<LegalState> {
  if (!(await validOrigin())) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const legal = legalFromForm(form);
  if (!legal) return { error: 'invalid', values: legalDraft(form) };
  try {
    await setSellerLegal(token, legal);
  } catch {
    return { error: 'unavailable', values: legalDraft(form) };
  }
  revalidatePath('/account');
  return { done: true };
}
