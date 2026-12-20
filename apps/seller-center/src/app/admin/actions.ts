'use server';

import { PRODUCT_SPEC_KEYS, shopPhone, type SellerTermsInput } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  AdminApiError,
  closeCustomer,
  closeSeller,
  deleteReviewAdmin,
  removeOfferAdmin,
  removeProductAdmin,
  setOfferStatusAdmin,
  createCategory,
  moderateReview,
  removeGalleryPhoto,
  removePhoto,
  removeSellerVerification,
  verifySeller,
  setSellerStatus,
  changeCoupon,
  setOfferTerms,
  setSellerDeliveryRate,
  updateSellerProfile,
  saveBillingSettings,
  markStatementPaid,
  decidePromotion,
  decideSubscription,
  giftPromotion,
  setSellerTerms,
  decideAdTopup,
  sendAnnouncement,
  stopPromotion,
  adjustSellerCredit,
  savePlaceLimits,
  setSellerBilling,
  setCategoryCommission,
  updateCategory,
  inviteStaff,
  removeStaff,
  connectPlatformCourier,
  approveProfileChange,
  verifyMicroImport,
  refuseMicroImport,
  refuseProfileChange,
  updatePlatformCourier,
  refreshPlatformCourier,
  removePlatformCourier,
  saveDeliveryFees,
  adminSetSellerWhatsapp,
  adminSetSellerPhones,
  adminSetSellerHoliday,
  adminSetSellerLegal,
  adminCreateCoupon,
  adminEditProduct,
  adminMakeCover,
  adminUploadProductPhoto,
} from '@/lib/admin';
import { legalFromForm } from '@/lib/legal';
import { whatsappNumber } from '@/lib/whatsapp';
import { setAutoApprove } from '@/lib/api';
import { parseDinars, parseStock } from '@/lib/quick-edit';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface AdminState {
  readonly error?: AdminApiError['code'] | 'csrf';
  readonly done?: boolean;
}
const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

async function run(work: (token: string) => Promise<unknown>): Promise<AdminState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  try {
    await work(token);
  } catch (error) {
    return { error: error instanceof AdminApiError ? error.code : 'unavailable' };
  }
  // Detail pages live under /admin too.
  revalidatePath('/admin', 'layout');
  return { done: true };
}

export async function sellerStatusAction(_s: AdminState, form: FormData) {
  return run((token) =>
    setSellerStatus(
      token,
      str(form, 'sellerId'),
      str(form, 'status'),
      str(form, 'reason') || undefined,
    ),
  );
}
/** Both checks must be ticked: the badge states that staff saw both documents. */
export async function verifySellerAction(_s: AdminState, form: FormData) {
  const sellerId = str(form, 'sellerId');
  if (!UUID.test(sellerId)) return { error: 'invalid' as const };
  if (str(form, 'checkRegister') !== 'yes' || str(form, 'checkTaxId') !== 'yes')
    return { error: 'invalid' as const };
  return run((token) => verifySeller(token, sellerId));
}
export async function removeVerificationAction(_s: AdminState, form: FormData) {
  const sellerId = str(form, 'sellerId');
  const reason = str(form, 'reason');
  if (!UUID.test(sellerId) || !reason) return { error: 'invalid' as const };
  return run((token) => removeSellerVerification(token, sellerId, reason));
}
export async function createCategoryAction(_s: AdminState, form: FormData) {
  return run((token) =>
    createCategory(token, {
      slug: str(form, 'slug').toLowerCase(),
      titleFr: str(form, 'titleFr'),
      titleAr: str(form, 'titleAr'),
      titleEn: str(form, 'titleEn'),
    }),
  );
}
export async function updateCategoryAction(_s: AdminState, form: FormData) {
  return run((token) =>
    updateCategory(token, str(form, 'id'), {
      titleFr: str(form, 'titleFr'),
      titleAr: str(form, 'titleAr'),
      titleEn: str(form, 'titleEn'),
      status: str(form, 'status'),
      restrictionClass: str(form, 'restrictionClass'),
    }),
  );
}
/**
 * Accepts a product ID or a shop URL containing it (product slugs are p-<id>). With an extra
 * photo's address, that photo is taken down; otherwise the main photo.
 */
export async function removePhotoAction(_s: AdminState, form: FormData) {
  const id = UUID.exec(str(form, 'product').toLowerCase())?.[0];
  if (!id) return { error: 'invalid' } satisfies AdminState;
  const photo = str(form, 'photo');
  if (photo) {
    const mediaId = UUID.exec(photo.toLowerCase())?.[0];
    if (!mediaId) return { error: 'invalid' } satisfies AdminState;
    return run((token) => removeGalleryPhoto(token, id, mediaId));
  }
  return run((token) => removePhoto(token, id));
}

export async function moderateReviewAction(_s: AdminState, form: FormData) {
  const id = UUID.exec(str(form, 'reviewId').toLowerCase())?.[0];
  const expectedVersion = Number(str(form, 'version'));
  if (!id || !Number.isInteger(expectedVersion) || expectedVersion < 1)
    return { error: 'invalid' } satisfies AdminState;
  if (str(form, 'action') === 'PUBLISH')
    return run((token) => moderateReview(token, id, { action: 'PUBLISH', expectedVersion }));
  const reason = str(form, 'reason');
  if (reason.length < 3 || reason.length > 500) return { error: 'invalid' } satisfies AdminState;
  return run((token) => moderateReview(token, id, { action: 'HIDE', reason, expectedVersion }));
}

/** One staff action on an account or item, chosen by the form's `action` field. */
export async function accountAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const id = str(form, 'id');
  if (!UUID.test(id) || form.get('confirm') !== 'yes') return { error: 'invalid' };
  switch (str(form, 'action')) {
    case 'close-seller':
      return run((token) => closeSeller(token, id));
    case 'suspend-offer':
      return run((token) => setOfferStatusAdmin(token, id, 'SUSPENDED'));
    case 'restore-offer':
      return run((token) => setOfferStatusAdmin(token, id, 'APPROVED'));
    case 'remove-offer':
      return run((token) => removeOfferAdmin(token, id));
    case 'remove-product':
      return run((token) => removeProductAdmin(token, id));
    case 'delete-review':
      return run((token) => deleteReviewAdmin(token, id));
    case 'close-customer':
      return run((token) => closeCustomer(token, id));
    case 'coupon-on':
      return run((token) => changeCoupon(token, id, 'on'));
    case 'coupon-off':
      return run((token) => changeCoupon(token, id, 'off'));
    case 'delete-coupon':
      return run((token) => changeCoupon(token, id, 'delete'));
    default:
      return { error: 'invalid' };
  }
}

export interface InviteStaffState extends AdminState {
  readonly link?: string;
  readonly email?: string;
  readonly reason?: 'conflict' | 'full';
}

/** The administrator invites a staff member: the one-time link is shown to hand over. */
export async function inviteStaffAction(
  _s: InviteStaffState,
  form: FormData,
): Promise<InviteStaffState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const email = str(form, 'email').toLowerCase();
  const language = str(form, 'locale');
  const locale = language === 'ar' || language === 'en' ? language : 'fr';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254)
    return { error: 'invalid', email };
  try {
    const invited = await inviteStaff(token, email, locale);
    const host = h.get('host') ?? '';
    const origin =
      process.env['SELLER_WEB_ORIGIN'] ||
      `${/^(127\.0\.0\.1|localhost)(:|$)/.test(host) ? 'http' : 'https'}://${host}`;
    revalidatePath('/admin/staff');
    return {
      done: true,
      email,
      link: `${origin}/reset-password?token=${invited.setPasswordToken}&lang=${locale}&welcome=1`,
    };
  } catch (error) {
    if (error instanceof AdminApiError && error.code === 'conflict')
      return { error: 'conflict', reason: 'conflict', email };
    if (error instanceof AdminApiError && error.code === 'invalid')
      return { error: 'invalid', reason: 'full', email };
    return { error: error instanceof AdminApiError ? error.code : 'unavailable', email };
  }
}

export async function removeStaffAction(_s: AdminState, form: FormData) {
  const userId = str(form, 'userId');
  if (!UUID.test(userId)) return { error: 'invalid' as const };
  return run((token) => removeStaff(token, userId));
}

export interface AutoApproveState extends AdminState {
  /** What was waiting and went live when the switch was turned on. */
  readonly approved?: { readonly offers: number; readonly products: number };
}
/** Automatic approval of offers and products, for every seller or for one (sellerId). */
export async function autoApproveAction(
  _s: AutoApproveState,
  form: FormData,
): Promise<AutoApproveState> {
  const sellerId = str(form, 'sellerId');
  let approved: AutoApproveState['approved'];
  const state = await run(async (token) => {
    const result = await setAutoApprove(
      token,
      /^[0-9a-f-]{36}$/.test(sellerId) && UUID.test(sellerId) ? sellerId : null,
      str(form, 'autoApprove') === 'on',
    );
    approved = result.approved;
  });
  revalidatePath('/moderation');
  revalidatePath('/moderation/products');
  return approved ? { ...state, approved } : state;
}

/** The shop's public name and description, corrected by staff. */
export async function sellerProfileAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const profile = {
    name: str(form, 'name'),
    descriptionFr: str(form, 'descriptionFr'),
    descriptionAr: str(form, 'descriptionAr'),
  };
  if (!UUID.test(sellerId) || !profile.name || !profile.descriptionFr || !profile.descriptionAr)
    return { error: 'invalid' };
  return run((token) => updateSellerProfile(token, sellerId, profile));
}

/** An offer's price (dinars) and stock, corrected by staff; other terms stay. */
export async function offerTermsAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const offerId = str(form, 'offerId');
  const priceMinor = parseDinars(str(form, 'price'));
  const availableQuantity = parseStock(str(form, 'stock'));
  const expectedVersion = Number(str(form, 'version'));
  if (
    !UUID.test(offerId) ||
    priceMinor === undefined ||
    availableQuantity === undefined ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  )
    return { error: 'invalid' };
  return run((token) =>
    setOfferTerms(token, offerId, { priceMinor, availableQuantity, expectedVersion }),
  );
}

/** A shop's delivery price for one place (dinars), or that place switched on or off. */
export async function deliveryRateAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const destinationId = str(form, 'destinationId');
  const fee = str(form, 'fee');
  const shippingFeeMinor = fee === '0' ? 0 : parseDinars(fee);
  const expectedVersion = Number(str(form, 'version'));
  const codCollector = str(form, 'codCollector') === 'SELLER_COURIER' ? 'SELLER_COURIER' : 'SELLER';
  if (
    !UUID.test(sellerId) ||
    !UUID.test(destinationId) ||
    shippingFeeMinor === undefined ||
    !Number.isSafeInteger(expectedVersion)
  )
    return { error: 'invalid' };
  return run((token) =>
    setSellerDeliveryRate(token, sellerId, destinationId, {
      expectedVersion,
      enabled: str(form, 'enabled') === 'on',
      shippingFeeMinor,
      codCollector,
    }),
  );
}

/** "12,5" (percent) -> 1250 basis points; empty -> null; undefined when not a rate. */
function bps(value: string): number | null | undefined {
  const text = value.replace(',', '.').replace('%', '').trim();
  if (!text) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(text)) return undefined;
  const result = Math.round(Number(text) * 100);
  return result <= 5000 ? result : undefined;
}

/** Revenue settings (Admin > Revenus): rates in %, prices in dinars. */
export async function adTopupDecisionAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const id = str(form, 'id');
  if (
    !/^[0-9a-f-]{36}$/.test(id) ||
    str(form, 'confirmed') !== 'yes' ||
    !['yes', 'no'].includes(str(form, 'approved'))
  )
    return { error: 'invalid' };
  return run((token) => decideAdTopup(token, id, str(form, 'approved') === 'yes'));
}

export async function billingSettingsAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const dinars = (key: string) => {
    const text = str(form, key);
    return text === '0' ? 0 : parseDinars(text);
  };
  const values = {
    commissionBps: bps(str(form, 'commission')),
    proCommissionBps: bps(str(form, 'proCommission')),
    proPriceMinor: dinars('proPrice'),
    freeOfferLimit: Number(str(form, 'freeOfferLimit')),
    searchDayMinor: dinars('searchDay'),
    categoryDayMinor: dinars('categoryDay'),
    homeDayMinor: dinars('homeDay'),
    featuredWeekMinor: dinars('featuredWeek'),
    productDayMinor: dinars('productDay'),
    cartDayMinor: dinars('cartDay'),
    bannerWeekMinor: dinars('bannerWeek'),
    graceDays: Number(str(form, 'graceDays')),
    autoStart: str(form, 'autoStart') === 'yes',
    packDiscountBps: bps(str(form, 'packDiscount')),
    paymentDetails: String(form.get('paymentDetails') ?? '')
      .trim()
      .slice(0, 1000),
  };
  if (
    typeof values.commissionBps !== 'number' ||
    typeof values.proCommissionBps !== 'number' ||
    typeof values.packDiscountBps !== 'number' ||
    [
      values.proPriceMinor,
      values.searchDayMinor,
      values.categoryDayMinor,
      values.homeDayMinor,
      values.featuredWeekMinor,
      values.productDayMinor,
      values.cartDayMinor,
      values.bannerWeekMinor,
    ].some((v) => v === undefined) ||
    !Number.isInteger(values.freeOfferLimit) ||
    values.freeOfferLimit < 1 ||
    !Number.isInteger(values.graceDays) ||
    values.graceDays < 1 ||
    values.graceDays > 90
  )
    return { error: 'invalid' };
  const settings = values as typeof values & {
    commissionBps: number;
    proCommissionBps: number;
    packDiscountBps: number;
  };
  return run((token) =>
    saveBillingSettings(token, {
      ...settings,
      proPriceMinor: settings.proPriceMinor ?? 0,
      searchDayMinor: settings.searchDayMinor ?? 0,
      categoryDayMinor: settings.categoryDayMinor ?? 0,
      homeDayMinor: settings.homeDayMinor ?? 0,
      featuredWeekMinor: settings.featuredWeekMinor ?? 0,
      productDayMinor: settings.productDayMinor ?? 0,
      cartDayMinor: settings.cartDayMinor ?? 0,
      bannerWeekMinor: settings.bannerWeekMinor ?? 0,
    }),
  );
}

export async function markPaidAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const id = str(form, 'statementId');
  const method = str(form, 'method');
  if (!UUID.test(id) || !['CCP', 'BARIDIMOB', 'TRANSFER', 'CASH', 'OTHER'].includes(method))
    return { error: 'invalid' };
  return run((token) =>
    markStatementPaid(token, id, method as 'CCP' | 'BARIDIMOB' | 'TRANSFER' | 'CASH' | 'OTHER'),
  );
}

export async function promotionDecisionAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const id = str(form, 'promotionId');
  if (!UUID.test(id)) return { error: 'invalid' };
  const approve = str(form, 'decision') === 'approve';
  return run((token) => decidePromotion(token, id, approve, str(form, 'reason') || undefined));
}

/** How many promotions each place takes at once; empty: no limit (search only). */
export async function placeLimitsAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const kinds = ['SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART', 'BANNER'] as const;
  const limits: Partial<Record<(typeof kinds)[number], number | null>> = {};
  for (const kind of kinds) {
    const text = str(form, `limit-${kind}`);
    if (text === '') {
      if (kind !== 'SEARCH') return { error: 'invalid' };
      limits[kind] = null;
      continue;
    }
    const value = Number(text);
    if (!Number.isInteger(value) || value < 0 || value > 1000) return { error: 'invalid' };
    limits[kind] = value;
  }
  return run((token) => savePlaceLimits(token, limits));
}

/** Add or remove a seller's ad credit by hand, with a reason the seller sees. */
export async function adjustCreditAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const direction = str(form, 'direction');
  const reason = str(form, 'reason');
  const note = str(form, 'note');
  const amountMinor = parseDinars(str(form, 'amount'));
  if (
    !UUID.test(sellerId) ||
    (direction !== 'ADD' && direction !== 'REMOVE') ||
    (reason !== 'GOODWILL' &&
      reason !== 'CORRECTION' &&
      reason !== 'REFUND' &&
      reason !== 'OTHER') ||
    note.length < 3 ||
    note.length > 200 ||
    amountMinor === undefined ||
    amountMinor < 100 ||
    str(form, 'confirm') !== 'yes'
  )
    return { error: 'invalid' };
  return run((token) =>
    adjustSellerCredit(token, sellerId, { direction, amountMinor, reason, note }),
  );
}

/** Stop a running promotion early; staff confirm first (the form requires it). */
export async function stopPromotionAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const id = str(form, 'promotionId');
  const reason = str(form, 'reason').trim();
  if (!UUID.test(id) || str(form, 'confirm') !== 'yes' || reason.length > 300)
    return { error: 'invalid' };
  return run((token) => stopPromotion(token, id, reason || undefined));
}

/** A vendor's plan and own commission rate (empty: the category's or the plan's). */
export async function sellerBillingAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const plan = str(form, 'plan');
  const rate = bps(str(form, 'commission'));
  if (!UUID.test(sellerId) || (plan !== 'FREE' && plan !== 'PRO') || rate === undefined)
    return { error: 'invalid' };
  return run((token) => setSellerBilling(token, sellerId, { plan, commissionBps: rate }));
}

export async function categoryCommissionAction(
  _s: AdminState,
  form: FormData,
): Promise<AdminState> {
  const id = str(form, 'categoryId');
  const rate = bps(str(form, 'commission'));
  if (!UUID.test(id) || rate === undefined) return { error: 'invalid' };
  return run((token) => setCategoryCommission(token, id, rate));
}

// Admin › Livraison: Atlas DZ's courier accounts (keys go straight to the API, sealed there).
const PROVIDERS = new Set(['yalidine', 'guepex', 'ecotrack']);
export async function connectCourierAction(_s: AdminState, form: FormData) {
  const provider = str(form, 'provider');
  const name = str(form, 'name');
  const host = str(form, 'host').toLowerCase();
  const apiId = str(form, 'apiId');
  const key = str(form, 'token');
  if (!PROVIDERS.has(provider) || name.length < 2 || key.length < 8)
    return { error: 'invalid' as const };
  if (provider === 'ecotrack' ? !/^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$/.test(host) : !apiId)
    return { error: 'invalid' as const };
  return run((token) =>
    connectPlatformCourier(token, {
      provider,
      name,
      token: key,
      ...(provider === 'ecotrack' ? { host } : { apiId }),
    }),
  );
}
export async function courierEnabledAction(_s: AdminState, form: FormData) {
  const id = str(form, 'id');
  if (!UUID.test(id)) return { error: 'invalid' as const };
  return run((token) =>
    updatePlatformCourier(token, id, { enabled: str(form, 'enabled') === 'yes' }),
  );
}
export async function courierRefreshAction(_s: AdminState, form: FormData) {
  const id = str(form, 'id');
  if (!UUID.test(id)) return { error: 'invalid' as const };
  return run((token) => refreshPlatformCourier(token, id));
}
export async function courierRemoveAction(_s: AdminState, form: FormData) {
  const id = str(form, 'id');
  if (!UUID.test(id) || str(form, 'confirm') !== 'yes') return { error: 'invalid' as const };
  return run((token) => removePlatformCourier(token, id));
}
export async function deliveryFeesAction(_s: AdminState, form: FormData) {
  const feeDzd = Number(str(form, 'feeDzd').replace(',', '.'));
  const percent = Number(str(form, 'feePercent').replace(',', '.') || '0');
  const roundToMinor = Number(str(form, 'roundToMinor'));
  const staleDays = Number(str(form, 'staleDays'));
  if (
    !Number.isFinite(feeDzd) ||
    feeDzd < 0 ||
    feeDzd > 100_000 ||
    !Number.isFinite(percent) ||
    percent < 0 ||
    percent > 50 ||
    ![0, 100, 1000, 5000, 10000].includes(roundToMinor) ||
    !Number.isInteger(staleDays) ||
    staleDays < 1 ||
    staleDays > 60
  )
    return { error: 'invalid' as const };
  return run((token) =>
    saveDeliveryFees(token, {
      feeMinor: Math.round(feeDzd * 100),
      feeBps: Math.round(percent * 100),
      roundToMinor,
      staleDays,
    }),
  );
}

// À valider › Profils: publish or refuse a shop's profile change.
export async function approveProfileAction(_s: AdminState, form: FormData) {
  const id = str(form, 'id');
  if (!UUID.test(id)) return { error: 'invalid' as const };
  return run((token) => approveProfileChange(token, id));
}
export async function refuseProfileAction(_s: AdminState, form: FormData) {
  const id = str(form, 'id');
  const reason = str(form, 'reason');
  if (!UUID.test(id) || reason.length < 3 || reason.length > 500)
    return { error: 'invalid' as const };
  return run((token) => refuseProfileChange(token, id, reason));
}

// Micro-importation: verify or refuse a shop's documents (owner, 2026-12-20).
export async function verifyMicroImportAction(_s: AdminState, form: FormData) {
  const sellerId = str(form, 'sellerId');
  if (!UUID.test(sellerId)) return { error: 'invalid' as const };
  return run((token) => verifyMicroImport(token, sellerId));
}
export async function refuseMicroImportAction(_s: AdminState, form: FormData) {
  const sellerId = str(form, 'sellerId');
  const reason = str(form, 'reason');
  if (!UUID.test(sellerId) || reason.length < 3 || reason.length > 500)
    return { error: 'invalid' as const };
  return run((token) => refuseMicroImport(token, sellerId, reason));
}

// ---- A shop's terms, offered days, subscription requests (billing restructure, 2026-12-10) ----

const PLACE_KINDS = ['SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART', 'BANNER'] as const;

/** Discount %, then per place: allowed switch and own price in DA (empty: standard). */
export async function sellerTermsAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const discount = Number(str(form, 'discount') || '0');
  if (!UUID.test(sellerId) || !Number.isFinite(discount) || discount < 0 || discount > 50)
    return { error: 'invalid' };
  const places: SellerTermsInput['places'][number][] = [];
  for (const kind of PLACE_KINDS) {
    const raw = str(form, `price:${kind}`).replace(/\s/g, '').replace(',', '.');
    const price = raw === '' ? null : Math.round(Number(raw) * 100);
    if (price !== null && (!Number.isFinite(price) || price < 0)) return { error: 'invalid' };
    places.push({ kind, allowed: form.get(`allowed:${kind}`) === 'on', priceMinor: price });
  }
  return run((token) =>
    setSellerTerms(token, sellerId, { discountBps: Math.round(discount * 100), places }),
  );
}

export async function giftPromotionAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const kind = str(form, 'kind');
  const offerId = str(form, 'offerId');
  const days = Number(str(form, 'days'));
  if (
    !UUID.test(sellerId) ||
    !['SEARCH', 'CATEGORY', 'HOME', 'SHOP', 'PRODUCT', 'CART'].includes(kind) ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 90 ||
    (kind !== 'SHOP' && !UUID.test(offerId))
  )
    return { error: 'invalid' };
  return run((token) =>
    giftPromotion(token, sellerId, {
      kind: kind as 'SEARCH',
      ...(kind === 'SHOP' ? {} : { offerId }),
      days,
    }),
  );
}

export async function subscriptionDecisionAction(
  _s: AdminState,
  form: FormData,
): Promise<AdminState> {
  const id = str(form, 'subscriptionId');
  if (!UUID.test(id)) return { error: 'invalid' };
  const approve = str(form, 'decision') === 'approve';
  return run((token) => decideSubscription(token, id, approve, str(form, 'reason') || undefined));
}

/* Staff edit everything a shop edits itself (owner, 2026-12-11). */

export async function adminWhatsappAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const raw = form.get('remove') === '1' ? '' : str(form, 'phone');
  const phone = raw ? whatsappNumber(raw) : null;
  if (!UUID.test(sellerId) || (raw && !phone)) return { error: 'invalid' };
  return run((token) => adminSetSellerWhatsapp(token, sellerId, phone));
}

export async function adminPhonesAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const phone1 = shopPhone(str(form, 'phone1'));
  const second = str(form, 'phone2');
  const phone2 = second ? shopPhone(second) : null;
  if (!UUID.test(sellerId) || !phone1 || (second && !phone2)) return { error: 'invalid' };
  return run((token) => adminSetSellerPhones(token, sellerId, phone1, phone2));
}

export async function adminHolidayAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  let until: string | null = null;
  if (form.get('reopen') !== '1') {
    const day = str(form, 'until');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'invalid' };
    until = new Date(`${day}T23:59:00+01:00`).toISOString();
  }
  if (!UUID.test(sellerId)) return { error: 'invalid' };
  return run((token) => adminSetSellerHoliday(token, sellerId, until));
}

export async function adminLegalAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const legal = legalFromForm(form);
  if (!UUID.test(sellerId) || !legal) return { error: 'invalid' };
  return run((token) => adminSetSellerLegal(token, sellerId, legal));
}

export async function adminCouponAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const sellerId = str(form, 'sellerId');
  const automatic = str(form, 'mode') === 'automatic';
  const code = str(form, 'code').toUpperCase();
  const percentOff = Number(str(form, 'percentOff'));
  const min = str(form, 'min');
  const minSubtotalMinor = min ? parseDinars(min) : 0;
  const uses = str(form, 'maxUses');
  const maxUses = uses ? Number(uses) : null;
  const day = str(form, 'endsAt');
  const endsAt = day ? new Date(`${day}T23:59:00+01:00`).toISOString() : null;
  if (
    !UUID.test(sellerId) ||
    !Number.isInteger(percentOff) ||
    percentOff < 1 ||
    percentOff > 90 ||
    minSubtotalMinor === undefined ||
    (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) ||
    (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) ||
    (!automatic && !/^[A-Z0-9_-]{3,32}$/.test(code))
  )
    return { error: 'invalid' };
  return run((token) =>
    adminCreateCoupon(token, sellerId, {
      ...(automatic ? { automatic: true as const } : { code }),
      percentOff,
      minSubtotalMinor,
      maxUses,
      endsAt,
    }),
  );
}

export interface DeliveryBulkState extends AdminState {
  readonly saved?: number;
  readonly failed?: number;
}

/** Several delivery places at once (« Enregistrer tout »): each one saved, failures counted. */
export async function deliveryBulkAction(
  _s: DeliveryBulkState,
  form: FormData,
): Promise<DeliveryBulkState> {
  const sellerId = str(form, 'sellerId');
  let changes: unknown;
  try {
    changes = JSON.parse(str(form, 'changes'));
  } catch {
    return { error: 'invalid' };
  }
  if (!UUID.test(sellerId) || !Array.isArray(changes) || changes.length > 3000)
    return { error: 'invalid' };
  const valid = changes.filter(
    (
      c,
    ): c is {
      destinationId: string;
      version: number;
      enabled: boolean;
      shippingFeeMinor: number;
      codCollector: 'SELLER' | 'SELLER_COURIER';
      useWilayaRate?: boolean;
      deliveryDays?: { min: number; max: number } | null;
    } =>
      typeof c === 'object' &&
      c !== null &&
      UUID.test(String((c as { destinationId?: unknown }).destinationId)) &&
      Number.isSafeInteger((c as { version?: unknown }).version) &&
      typeof (c as { enabled?: unknown }).enabled === 'boolean' &&
      Number.isSafeInteger((c as { shippingFeeMinor?: unknown }).shippingFeeMinor) &&
      (c as { shippingFeeMinor: number }).shippingFeeMinor >= 0,
  );
  if (valid.length !== changes.length) return { error: 'invalid' };
  let saved = 0;
  let failed = 0;
  const result = await run(async (token) => {
    for (const c of valid) {
      try {
        await setSellerDeliveryRate(token, sellerId, c.destinationId, {
          expectedVersion: c.version,
          enabled: c.enabled,
          shippingFeeMinor: c.shippingFeeMinor,
          codCollector: c.codCollector === 'SELLER_COURIER' ? 'SELLER_COURIER' : 'SELLER',
          ...(c.useWilayaRate === undefined ? {} : { useWilayaRate: c.useWilayaRate }),
          ...(c.deliveryDays === undefined ? {} : { deliveryDays: c.deliveryDays }),
        });
        saved += 1;
      } catch (error) {
        if (error instanceof AdminApiError && error.code === 'unauthorized') throw error;
        failed += 1;
      }
    }
  });
  if (result.error) return { ...result, saved, failed };
  return failed > 0 ? { error: 'conflict', saved, failed } : { done: true, saved, failed };
}

/** Staff edit a published product: names, descriptions, category, characteristics. */
export async function adminProductContentAction(
  _s: AdminState,
  form: FormData,
): Promise<AdminState> {
  const productId = str(form, 'productId');
  const categoryId = str(form, 'categoryId');
  const text = (key: string, max: number) => {
    const value = str(form, key);
    return value.length >= 1 && value.length <= max ? value : undefined;
  };
  const optional = (key: string, max: number) => (str(form, key) ? text(key, max) : null);
  const input = {
    titleFr: text('titleFr', 500),
    titleAr: text('titleAr', 500),
    titleEn: optional('titleEn', 500),
    descriptionFr: text('descriptionFr', 8000),
    descriptionAr: text('descriptionAr', 8000),
    descriptionEn: optional('descriptionEn', 8000),
  };
  const specs = PRODUCT_SPEC_KEYS.flatMap((key) => {
    const value = str(form, `spec-${key}`);
    return value ? [{ key, value: value.slice(0, 120) }] : [];
  });
  if (
    !UUID.test(productId) ||
    !UUID.test(categoryId) ||
    Object.values(input).some((value) => value === undefined)
  )
    return { error: 'invalid' };
  const result = await run((token) =>
    adminEditProduct(token, productId, {
      ...(input as {
        titleFr: string;
        titleAr: string;
        titleEn: string | null;
        descriptionFr: string;
        descriptionAr: string;
        descriptionEn: string | null;
      }),
      categoryId,
      specs,
    }),
  );
  revalidatePath('/moderation/products', 'layout');
  return result;
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Staff photos on a published product: add (cover or extra), make cover, remove. */
export async function adminProductPhotoAction(_s: AdminState, form: FormData): Promise<AdminState> {
  const productId = str(form, 'productId');
  const op = str(form, 'op');
  const mediaId = str(form, 'mediaId');
  if (!UUID.test(productId)) return { error: 'invalid' };
  let result: AdminState;
  if (op === 'add-cover' || op === 'add-gallery') {
    const file = form.get('photo');
    if (!(file instanceof File) || file.size === 0 || file.size > 5 * 1024 * 1024)
      return { error: 'invalid' };
    if (!PHOTO_TYPES.includes(file.type)) return { error: 'invalid' };
    const bytes = await file.arrayBuffer();
    result = await run((token) =>
      adminUploadProductPhoto(
        token,
        productId,
        bytes,
        file.type,
        op === 'add-cover' ? 'image' : 'gallery',
      ),
    );
  } else if (op === 'cover' && UUID.test(mediaId)) {
    result = await run((token) => adminMakeCover(token, productId, mediaId));
  } else if (op === 'remove' && UUID.test(mediaId)) {
    result = await run((token) => removeGalleryPhoto(token, productId, mediaId));
  } else if (op === 'remove-cover') {
    result = await run((token) => removePhoto(token, productId));
  } else return { error: 'invalid' };
  revalidatePath('/moderation/products', 'layout');
  return result;
}

/** Admin › Annonces: a message to every client, in the app and on their phones. */
export async function sendAnnouncementAction(_s: AdminState, form: FormData) {
  return run((token) =>
    sendAnnouncement(token, {
      title: { fr: str(form, 'titleFr'), ar: str(form, 'titleAr'), en: str(form, 'titleEn') },
      body: { fr: str(form, 'bodyFr'), ar: str(form, 'bodyAr'), en: str(form, 'bodyEn') },
      path: str(form, 'path') || null,
      audience: str(form, 'audience') === 'DEALS' ? 'DEALS' : 'ALL',
    }),
  );
}
