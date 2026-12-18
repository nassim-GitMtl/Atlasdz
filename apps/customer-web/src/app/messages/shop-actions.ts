'use server';
import { CatalogSlugSchema, SupportBodySchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { writeToShop } from '@/lib/orders-api';
import type { MessageState } from './actions';

/** Writes to a shop before ordering (owner, 2026-12-18): the first message opens the thread. */
export async function writeToShopAction(
  _state: MessageState,
  form: FormData,
): Promise<MessageState> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  const shop = CatalogSlugSchema.safeParse(form.get('shop'));
  const product = CatalogSlugSchema.safeParse(form.get('product'));
  const body = SupportBodySchema.safeParse(form.get('body'));
  if (!token || !shop.success || !body.success) return { error: true };
  try {
    await writeToShop(token, shop.data, body.data, product.success ? product.data : undefined);
  } catch {
    return { error: true };
  }
  revalidatePath(`/messages/shop/${shop.data}`);
  revalidatePath('/messages');
  return { sent: Date.now() };
}
