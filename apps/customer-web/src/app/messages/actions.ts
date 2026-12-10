'use server';
import { SupportBodySchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { sendOrderMessage } from '@/lib/orders-api';

export interface MessageState {
  readonly error?: boolean;
  readonly sent?: number;
}

/** Sends a message on an order's thread (the thread is created on the first one). */
export async function sendMessageAction(
  _state: MessageState,
  form: FormData,
): Promise<MessageState> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  const order = UuidSchema.safeParse(form.get('sellerOrderId'));
  const requestId = UuidSchema.safeParse(form.get('requestId'));
  const body = SupportBodySchema.safeParse(form.get('body'));
  if (!token || !order.success || !requestId.success || !body.success) return { error: true };
  try {
    await sendOrderMessage(token, order.data, { requestId: requestId.data, body: body.data });
  } catch {
    return { error: true };
  }
  revalidatePath(`/messages/${order.data}`);
  revalidatePath('/messages');
  return { sent: Date.now() };
}
