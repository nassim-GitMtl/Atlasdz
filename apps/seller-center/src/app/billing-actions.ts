'use server';
import { UuidSchema, RequestPromotionInputSchema, AdTopupInputSchema } from '@atlas/contracts';
import { moneyToMinor } from '@/lib/offer-input';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  SellerApiError,
  declareAdTopup,
  saveProBanner,
  cancelPromotion,
  renewPromotion,
  requestPromotion,
  setPromotionAutoRenew,
  setSellerPlan,
} from '@/lib/api';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface BillingState {
  readonly error?:
    'csrf' | 'unauthorized' | 'invalid' | 'promoted' | 'outOfStock' | 'full' | 'unavailable';
  readonly done?: boolean;
}

async function run(work: (token: string) => Promise<unknown>): Promise<BillingState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  try {
    await work(token);
  } catch (error) {
    if (error instanceof SellerApiError && error.reason === 'PLACE_FULL') return { error: 'full' };
    if (error instanceof SellerApiError && error.reason === 'ALREADY_PROMOTED')
      return { error: 'promoted' };
    if (error instanceof SellerApiError && error.reason === 'OUT_OF_STOCK')
      return { error: 'outOfStock' };
    if (error instanceof SellerApiError && error.code === 'unauthorized')
      return { error: 'unauthorized' };
    if (error instanceof SellerApiError && error.code === 'invalid') return { error: 'invalid' };
    return { error: 'unavailable' };
  }
  revalidatePath('/billing');
  revalidatePath('/promote');
  return { done: true };
}

/** Free or Pro, from "Abonnement et factures". */
export async function planAction(_s: BillingState, form: FormData): Promise<BillingState> {
  const plan = form.get('plan');
  if (plan !== 'FREE' && plan !== 'PRO') return { error: 'invalid' };
  return run((token) => setSellerPlan(token, plan));
}

export async function adTopupAction(_s: BillingState, form: FormData): Promise<BillingState> {
  const input = AdTopupInputSchema.safeParse({
    amountMinor: moneyToMinor(String(form.get('amount') ?? '')),
    method: form.get('method'),
    reference: form.get('reference'),
  });
  if (!input.success) return { error: 'invalid' };
  return run((token) => declareAdTopup(token, input.data));
}

export async function proBannerAction(_s: BillingState, form: FormData): Promise<BillingState> {
  const text = String(form.get('text') ?? '').trim();
  if (text.length > 160 || (text.length > 0 && text.length < 3)) return { error: 'invalid' };
  return run((token) => saveProBanner(token, text));
}

/** A promotion request: an offer in search, its category or the home page, or the shop. */
export async function promoteAction(_s: BillingState, form: FormData): Promise<BillingState> {
  const kind = form.get('kind');
  const days = Number(form.get('days'));
  const offer = UuidSchema.safeParse(form.get('offerId'));
  const startsOn = String(form.get('startsOn') ?? '');
  if (
    kind !== 'SEARCH' &&
    kind !== 'CATEGORY' &&
    kind !== 'HOME' &&
    kind !== 'SHOP' &&
    kind !== 'PACK' &&
    kind !== 'PRODUCT' &&
    kind !== 'CART' &&
    kind !== 'BANNER'
  )
    return { error: 'invalid' };
  if (!Number.isInteger(days) || days < 1 || days > 90) return { error: 'invalid' };
  if (kind !== 'SHOP' && !offer.success) return { error: 'invalid' };
  if (startsOn && !/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return { error: 'invalid' };
  const parsed = RequestPromotionInputSchema.safeParse({
    kind,
    days,
    ...(kind !== 'SHOP' && offer.success ? { offerId: offer.data } : {}),
    ...(startsOn ? { startsOn } : {}),
    autoRenew: form.get('autoRenew') === 'yes',
    ...(kind === 'BANNER' ? { headline: String(form.get('headline') ?? '') } : {}),
  });
  if (!parsed.success) return { error: 'invalid' };
  return run((token) => requestPromotion(token, parsed.data));
}

export async function cancelPromotionAction(
  _s: BillingState,
  form: FormData,
): Promise<BillingState> {
  const id = UuidSchema.safeParse(form.get('promotionId'));
  if (!id.success) return { error: 'invalid' };
  return run((token) => cancelPromotion(token, id.data));
}

/** "Renouveler": the same promotion (or pack) again, at today's prices. */
export async function renewPromotionAction(
  _s: BillingState,
  form: FormData,
): Promise<BillingState> {
  const id = UuidSchema.safeParse(form.get('promotionId'));
  if (!id.success) return { error: 'invalid' };
  return run((token) => renewPromotion(token, id.data));
}

/** Renew automatically at the end, on or off. */
export async function autoRenewAction(_s: BillingState, form: FormData): Promise<BillingState> {
  const id = UuidSchema.safeParse(form.get('promotionId'));
  if (!id.success) return { error: 'invalid' };
  return run((token) => setPromotionAutoRenew(token, id.data, form.get('on') === 'yes'));
}
