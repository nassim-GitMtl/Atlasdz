'use server';
import {
  CloseSellerOrderInputSchema,
  CreateCheckoutQuoteInputSchema,
  CourierChoiceSchema,
  DeskChoiceSchema,
  type CourierChoice,
  type DeskChoice,
  UuidSchema,
  WriteReviewInputSchema,
} from '@atlas/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { AuthApiError, registerGuest } from '@/lib/auth-client';
import { customerToken, getCart } from '@/lib/cart-api';
import { clientIp, keepCustomerSession } from '@/lib/customer-session';
import { mergeGuestCart } from '@/lib/guest-cart';
import { customerCheckoutEnabled, customerTrustedOrigin } from '@/lib/customer-security';
import {
  answerOrderConfirmation,
  cancelOrder,
  confirmDelivery,
  createQuote,
  OrderApiError,
  creditSponsoredClicks,
  placeOrder,
  setWhatsApp,
  type OrderFailure,
} from '@/lib/orders-api';
import { readOnly } from '@/lib/cart-choice';
import { localizedHref, resolveLocale } from '@/lib/i18n';
import { readClicks, SPONSORED_COOKIE } from '@/lib/sponsored-clicks';
import { rateShop, ReviewApiError, writeReview, type ReviewFailure } from '@/lib/reviews-api';

export interface OrderActionState {
  readonly error?: OrderFailure | 'invalid' | 'csrf' | 'exists' | 'limited';
  readonly cancelled?: boolean;
  readonly confirmed?: boolean;
}
/**
 * After an order: the sponsored clicks kept in the last 7 days credit the sellers' promotions
 * (the API checks the order is the buyer's and holds the promoted products). Never blocks it.
 */
async function creditClicks(token: string, orderId: string) {
  const jar = await cookies();
  const clickIds = readClicks(jar.get(SPONSORED_COOKIE)?.value);
  if (clickIds.length === 0) return;
  await creditSponsoredClicks(token, orderId, clickIds).catch(() => undefined);
  jar.delete(SPONSORED_COOKIE);
}

export async function confirmDeliveryAction(
  _state: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const input = CloseSellerOrderInputSchema.safeParse({
    expectedVersion: Number(form.get('version')),
  });
  if (!id.success || !input.success || form.get('confirmReceipt') !== 'yes')
    return { error: 'invalid' };
  try {
    const order = await confirmDelivery(token, id.data, input.data.expectedVersion);
    revalidatePath(`/orders/${order.orderId}`);
    revalidatePath('/orders');
    return { confirmed: true };
  } catch (error) {
    return failure(error);
  }
}
async function authorized() {
  const h = await headers();
  return (
    customerTrustedOrigin(process.env, h.get('origin'), h.get('host')) &&
    customerCheckoutEnabled(process.env, h.get('host'))
  );
}
const failure = (error: unknown): OrderActionState => ({
  error: error instanceof OrderApiError ? error.code : 'unavailable',
});
export async function quoteAction(
  _state: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const lang = resolveLocale(form.get('lang'));
  let token = await customerToken();
  const input = CreateCheckoutQuoteInputSchema.safeParse({
    // Guests have no account cart yet: the real version is read once it exists.
    expectedCartVersion: token ? Number(form.get('version')) : 1,
    destinationId: form.get('destinationId'),
    deliveryContact: {
      recipientName: form.get('recipientName'),
      phone: form.get('phone'),
      // Optional: an empty field is simply left out.
      ...(String(form.get('note') ?? '').trim() ? { note: form.get('note') } : {}),
    },
  });
  if (!input.success) return { error: 'invalid' };
  // Optional seller discount code: letters and digits only, checked by the API.
  const coupon = String(form.get('coupon') ?? '')
    .trim()
    .toUpperCase();
  if (coupon && !/^[A-Z0-9]{4,20}$/.test(coupon)) return { error: 'coupon' };
  // Atlas DZ's couriers chosen per shop (sellerId|accountId|HOME or DESK|office); the API
  // prices each again and checks the office.
  const couriers: CourierChoice[] = [];
  for (const value of form.getAll('courier')) {
    const [sellerId, accountId, mode, deskId] = String(value).split('|');
    const choice = CourierChoiceSchema.safeParse({
      sellerId,
      accountId,
      mode,
      ...(mode === 'DESK' ? { deskId } : {}),
    });
    if (!choice.success) return { error: 'invalid' };
    couriers.push(choice.data);
  }
  // The office picked per shop (livraison simple): fields desk-<sellerId>, checked by the API.
  const desks: DeskChoice[] = [];
  for (const [key, value] of form.entries()) {
    if (!key.startsWith('desk-') || value === '') continue;
    const choice = DeskChoiceSchema.safeParse({ sellerId: key.slice(5), deskId: String(value) });
    if (!choice.success) return { error: 'invalid' };
    desks.push(choice.data);
  }
  // Only these products are ordered (« Acheter », or the ticked ones in the cart).
  const only = readOnly(String(form.get('only') ?? ''));
  if (form.get('only') && !only) return { error: 'invalid' };
  let expectedCartVersion = input.data.expectedCartVersion;
  if (!token) {
    // Checkout without an account: the account is created now and the cookie cart moves into
    // it. With an email, a set-password link is sent; without one (optional), the buyer
    // follows the order through the private link shown on the order page.
    const email = String(form.get('email') ?? '').trim();
    try {
      token = await keepCustomerSession(await registerGuest(email || null, lang, await clientIp()));
      await mergeGuestCart(token);
      expectedCartVersion = (await getCart(token)).version;
    } catch (error) {
      if (error instanceof AuthApiError && (error.code === 'exists' || error.code === 'limited'))
        return { error: error.code };
      if (error instanceof AuthApiError && error.code === 'format') return { error: 'invalid' };
      return { error: 'unavailable' };
    }
  }
  let id: string;
  try {
    id = (
      await createQuote(
        token,
        expectedCartVersion,
        input.data.destinationId,
        input.data.deliveryContact,
        form.get('acceptPreorder') === 'yes',
        coupon,
        // The API prices it again and refuses it where a seller does not offer it.
        form.get('deliveryMode') === 'STOP_DESK' ? 'STOP_DESK' : 'HOME',
        couriers,
        only ?? [],
        desks,
      )
    ).id;
  } catch (error) {
    return failure(error);
  }
  // One-page checkout: the order is placed at once. A refusal is explained on the same page
  // (open-order limit, phone, delivery…); only a changed price opens this quote's review page.
  // WhatsApp updates on for every order (owner, 2026-12-22); the form says so under the phone.
  await setWhatsApp(token, true).catch(() => undefined);
  if (form.get('direct') === '1') {
    const placed = await placeOrder(token, id)
      .then((order) => ({ orderId: order.id, error: null }))
      .catch((error: unknown) => ({ orderId: null, error }));
    if (placed.orderId !== null) {
      await creditClicks(token, placed.orderId);
      revalidatePath('/cart');
      revalidatePath('/orders');
      redirect(`${localizedHref(`/orders/${placed.orderId}`, lang)}&placed=1`);
    }
    const refused = failure(placed.error);
    if (refused.error !== 'changed' && refused.error !== 'expired') return refused;
  }
  redirect(localizedHref(`/checkout/${id}`, lang));
}
export async function placeAction(
  _state: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const id = UuidSchema.safeParse(form.get('quoteId'));
  if (!id.success) return { error: 'invalid' };
  if (process.env['ATLAS_LIVE_CHECKOUT'] === 'true' && form.get('acceptTerms') !== 'yes')
    return { error: 'terms' };
  let orderId: string;
  try {
    orderId = (await placeOrder(token, id.data)).id;
  } catch (error) {
    return failure(error);
  }
  await creditClicks(token, orderId);
  revalidatePath('/cart');
  revalidatePath('/orders');
  redirect(`${localizedHref(`/orders/${orderId}`, resolveLocale(form.get('lang')))}&placed=1`);
}
export async function cancelAction(
  _state: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const input = CloseSellerOrderInputSchema.safeParse({
    expectedVersion: Number(form.get('version')),
  });
  if (!id.success || !input.success) return { error: 'invalid' };
  try {
    const order = await cancelOrder(token, id.data, input.data.expectedVersion);
    revalidatePath(`/orders/${order.orderId}`);
    revalidatePath('/orders');
    return { cancelled: true };
  } catch (error) {
    return failure(error);
  }
}

export interface ReviewActionState {
  readonly error?: ReviewFailure | 'csrf';
  readonly saved?: boolean;
}

/** The buyer rates a delivered item (or edits that rating) from the order page. */
export async function reviewAction(
  _state: ReviewActionState,
  form: FormData,
): Promise<ReviewActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const orderId = UuidSchema.safeParse(form.get('orderId'));
  const sellerOrderId = UuidSchema.safeParse(form.get('sellerOrderId'));
  const productId = UuidSchema.safeParse(form.get('productId'));
  const comment = String(form.get('comment') ?? '').trim();
  const input = WriteReviewInputSchema.safeParse({
    rating: Number(form.get('rating')),
    body: comment === '' ? null : comment,
    expectedVersion: Number(form.get('version') ?? 0),
  });
  if (!orderId.success || !sellerOrderId.success || !productId.success || !input.success)
    return { error: 'invalid' };
  try {
    await writeReview(token, sellerOrderId.data, productId.data, input.data);
    revalidatePath(`/orders/${orderId.data}`);
    return { saved: true };
  } catch (error) {
    return { error: error instanceof ReviewApiError ? error.code : 'unavailable' };
  }
}

/** The buyer rates the shop of a delivered order, 1 to 5 stars (owner, 2026-12-18). */
export async function shopRatingAction(
  _state: ReviewActionState,
  form: FormData,
): Promise<ReviewActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const orderId = UuidSchema.safeParse(form.get('orderId'));
  const sellerOrderId = UuidSchema.safeParse(form.get('sellerOrderId'));
  const rating = Number(form.get('rating'));
  if (!orderId.success || !sellerOrderId.success || !Number.isInteger(rating))
    return { error: 'invalid' };
  if (rating < 1 || rating > 5) return { error: 'invalid' };
  try {
    await rateShop(token, sellerOrderId.data, rating);
    revalidatePath(`/orders/${orderId.data}`);
    return { saved: true };
  } catch (error) {
    return { error: error instanceof ReviewApiError ? error.code : 'unavailable' };
  }
}

/** The client confirms the order from their account, or says it is not theirs (2026-12-12). */
export async function answerConfirmationAction(
  _state: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  if (!(await authorized())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const id = UuidSchema.safeParse(form.get('orderId'));
  const answer = form.get('answer');
  if (!id.success || (answer !== 'CONFIRMED' && answer !== 'DISOWNED')) return { error: 'invalid' };
  try {
    await answerOrderConfirmation(token, id.data, answer);
    revalidatePath(`/orders/${id.data}`);
    revalidatePath('/orders');
    return { confirmed: true };
  } catch (error) {
    return failure(error);
  }
}
