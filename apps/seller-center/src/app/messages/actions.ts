'use server';
import { SupportBodySchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { sendOrderMessage } from '@/lib/api';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface MessageState {
  readonly error?: boolean;
  readonly sent?: number;
}

/** The shop writes on an order's thread (created on the first message). */
export async function sendMessageAction(
  _state: MessageState,
  form: FormData,
): Promise<MessageState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await accessToken();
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
