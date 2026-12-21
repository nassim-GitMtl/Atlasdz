'use server';

import { MAX_PACK_SIZE, UuidSchema, type CustomerCart } from '@atlas/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  CartApiError,
  createCustomerSession,
  CUSTOMER_COOKIE,
  customerToken,
  getCart,
  revokeCustomerSession,
  setCartItem,
} from '@/lib/cart-api';
import { customerLocalEnabled, customerTrustedOrigin } from '@/lib/customer-security';
import {
  guestCart,
  mergeGuestCart,
  readGuestCart,
  withLine,
  writeGuestCart,
} from '@/lib/guest-cart';
import { CatalogSlugSchema } from '@atlas/contracts';
import { localizedHref, resolveLocale } from '@/lib/i18n';
import { getOrder } from '@/lib/orders-api';

export interface CartActionState {
  readonly error?:
    'auth' | 'conflict' | 'stock' | 'limit' | 'unavailable' | 'invalid' | 'csrf' | 'logoutFailure';
  readonly added?: boolean;
  /** After an add: what the cart holds now, for the "added to cart" panel. */
  readonly cart?: CartSummary;
}
export interface CartSummary {
  readonly count: number;
  readonly subtotalMinor: number;
  readonly sellerIds: readonly string[];
  /** This offer's quantity in the cart now. */
  readonly quantity: number;
}
function summarize(cart: CustomerCart, offerId: string): CartSummary {
  const available = cart.items.filter((line) => line.state === 'AVAILABLE');
  return {
    count: available.reduce((sum, line) => sum + line.quantity, 0),
    subtotalMinor: available.reduce((sum, line) => sum + (line.lineSubtotalMinor ?? 0), 0),
    sellerIds: [
      ...new Set(available.flatMap((line) => (line.offer ? [line.offer.seller.id] : []))),
    ],
    quantity: cart.items.find((line) => line.offerId === offerId)?.quantity ?? 0,
  };
}
const locale = (form: FormData) => resolveLocale(form.get('lang'));
async function trusted() {
  const h = await headers();
  return customerTrustedOrigin(process.env, h.get('origin'), h.get('host'));
}
const failure = (error: unknown): CartActionState => ({
  error: error instanceof CartApiError ? error.code : 'unavailable',
});
export async function addCartAction(
  _state: CartActionState,
  form: FormData,
): Promise<CartActionState> {
  if (!(await trusted())) return { error: 'csrf' };
  const token = await customerToken();
  const id = UuidSchema.safeParse(form.get('offerId'));
  if (!id.success) return { error: 'invalid' };
  // Quantity picked on the product page (1–99); absent means 1.
  const rawAdd = String(form.get('quantity') ?? '1');
  if (!/^[1-9]\d?$/.test(rawAdd)) return { error: 'invalid' };
  const add = Number(rawAdd);
  // A pack chosen on the product page (owner, 2026-12-21); absent or 1: single pieces.
  const rawPack = String(form.get('packSize') ?? '1');
  if (!/^[1-9]\d{0,2}$/.test(rawPack) || Number(rawPack) > MAX_PACK_SIZE)
    return { error: 'invalid' };
  const packSize = Number(rawPack);
  // « Acheter » (canvas 2b, owner 2026-12-17): exactly this quantity, then checkout of this
  // item alone; the rest of the cart stays for later.
  const buy = form.get('intent') === 'buy';
  if (!token) {
    // No account needed to shop: the cart stays in a cookie until checkout or sign-in.
    const slug = CatalogSlugSchema.safeParse(form.get('productSlug'));
    if (!slug.success) return { error: 'invalid' };
    const lines = await readGuestCart();
    // Another pack of the same offer replaces the line's choice.
    const held = lines.find((line) => line.offerId === id.data);
    const quantity = buy || (held?.packSize ?? 1) !== packSize ? add : (held?.quantity ?? 0) + add;
    if (quantity > 99) return { error: 'invalid' };
    const next = withLine(lines, {
      offerId: id.data,
      slug: slug.data,
      quantity,
      ...(packSize > 1 ? { packSize } : {}),
    });
    if (next === null) return { error: 'limit' };
    await writeGuestCart(next);
    revalidatePath('/cart');
    if (buy) redirect(localizedHref('/checkout', locale(form), { only: id.data }));
    const summary = await guestCart(next)
      .then((cart) => summarize(cart, id.data))
      .catch(() => undefined);
    return { added: true, ...(summary ? { cart: summary } : {}) };
  }
  try {
    const cart = await getCart(token);
    const held = cart.items.find((item) => item.offerId === id.data);
    const quantity = buy || (held?.packSize ?? 1) !== packSize ? add : (held?.quantity ?? 0) + add;
    if (quantity > 99) return { error: 'invalid' };
    // The API answers with the updated cart: no second read.
    const next = await setCartItem(token, id.data, quantity, cart.version, packSize);
    revalidatePath('/cart');
    if (!buy) return { added: true, cart: summarize(next, id.data) };
  } catch (error) {
    return failure(error);
  }
  redirect(localizedHref('/checkout', locale(form), { only: id.data }));
}
export async function updateCartAction(
  _state: CartActionState,
  form: FormData,
): Promise<CartActionState> {
  if (!(await trusted())) return { error: 'csrf' };
  const token = await customerToken();
  const id = UuidSchema.safeParse(form.get('offerId'));
  const rawQuantity = form.get('remove') === '1' ? '0' : String(form.get('quantity') ?? '');
  const rawVersion = String(form.get('version') ?? '');
  if (
    !id.success ||
    !/^(?:0|[1-9]\d?)$/.test(rawQuantity) ||
    !/^(?:0|[1-9]\d{0,9})$/.test(rawVersion)
  )
    return { error: 'invalid' };
  if (!token) {
    const lines = await readGuestCart();
    const current = lines.find((line) => line.offerId === id.data);
    if (!current) return { error: 'invalid' };
    const quantity = Number(rawQuantity);
    await writeGuestCart(
      withLine(
        lines,
        quantity === 0 ? { offerId: id.data, quantity: 0 } : { ...current, quantity },
      ) ?? lines,
    );
    revalidatePath('/cart');
    return {};
  }
  try {
    await setCartItem(token, id.data, Number(rawQuantity), Number(rawVersion));
    revalidatePath('/cart');
    return {};
  } catch (error) {
    return failure(error);
  }
}
export async function customerLoginAction(
  _state: CartActionState,
  form: FormData,
): Promise<CartActionState> {
  if (!(await trusted())) return { error: 'csrf' };
  if (!customerLocalEnabled(process.env, (await headers()).get('host'))) return { error: 'auth' };
  try {
    const issued = await createCustomerSession();
    if (new Date(issued.expiresAt).getTime() <= Date.now()) return { error: 'auth' };
    (await cookies()).set(CUSTOMER_COOKIE, issued.accessToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
      path: '/',
      expires: new Date(issued.expiresAt),
    });
    await mergeGuestCart(issued.accessToken).catch(() => undefined);
  } catch (error) {
    return failure(error);
  }
  redirect(localizedHref('/cart', locale(form)));
}
export async function customerLogoutAction(
  _state: CartActionState,
  form: FormData,
): Promise<CartActionState> {
  if (!(await trusted())) return { error: 'csrf' };
  const token = await customerToken();
  if (token) {
    try {
      await revokeCustomerSession(token);
    } catch (error) {
      if (!(error instanceof CartApiError && error.code === 'auth'))
        return { error: 'logoutFailure' };
    }
  }
  (await cookies()).delete(CUSTOMER_COOKIE);
  redirect(localizedHref('/cart', locale(form)));
}

export interface ReorderState {
  readonly error?: 'auth' | 'csrf' | 'none' | 'unavailable';
}

/**
 * Puts an earlier order's items back in the account cart (same quantities, at most 99 each).
 * Items no longer on sale are skipped; the cart then shows current prices and stock.
 */
export async function reorderAction(_state: ReorderState, form: FormData): Promise<ReorderState> {
  if (!(await trusted())) return { error: 'csrf' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const orderId = UuidSchema.safeParse(form.get('orderId'));
  if (!orderId.success) return { error: 'unavailable' };
  let order;
  try {
    order = await getOrder(token, orderId.data);
  } catch {
    return { error: 'unavailable' };
  }
  let added = 0;
  for (const item of order.sellerOrders.flatMap((sellerOrder) => sellerOrder.snapshot.items)) {
    // One retry when the cart changed in between (version conflict).
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const cart = await getCart(token);
        const packSize = item.packSize ?? 1;
        const held = cart.items.find((line) => line.offerId === item.offerId);
        const current = held?.packSize === packSize ? held.quantity : 0;
        await setCartItem(
          token,
          item.offerId,
          Math.min(99, current + item.quantity),
          cart.version,
          packSize,
        );
        added += 1;
        break;
      } catch (error) {
        if (!(error instanceof CartApiError) || error.code !== 'conflict') break;
      }
    }
  }
  if (added === 0) return { error: 'none' };
  revalidatePath('/cart');
  redirect(localizedHref('/cart', locale(form), { reordered: String(added) }));
}
