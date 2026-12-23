'use server';
import { CloseSellerMessageInputSchema, SupportBodySchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { answerShopChat, closeMessage, sendOrderMessage } from '@/lib/api';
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

/** The shop answers a client who wrote before ordering (owner, 2026-12-18). */
export async function answerShopChatAction(
  _state: MessageState,
  form: FormData,
): Promise<MessageState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await accessToken();
  const thread = UuidSchema.safeParse(form.get('threadId'));
  const body = SupportBodySchema.safeParse(form.get('body'));
  if (!token || !thread.success || !body.success) return { error: true };
  try {
    await answerShopChat(token, thread.data, body.data);
  } catch {
    return { error: true };
  }
  revalidatePath(`/messages/clients/${thread.data}`);
  revalidatePath('/messages');
  return { sent: Date.now() };
}

/** « Fermer — c'est réglé » (owner, 2026-12-23). */
export async function closeMessageAction(
  _state: MessageState,
  form: FormData,
): Promise<MessageState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await accessToken();
  const input = CloseSellerMessageInputSchema.required().safeParse(Object.fromEntries(form));
  if (!token || !input.success) return { error: true };
  try {
    await closeMessage(token, input.data);
  } catch {
    return { error: true };
  }
  // The counters of the menu and the bell are on every page.
  revalidatePath('/', 'layout');
  return { sent: Date.now() };
}
