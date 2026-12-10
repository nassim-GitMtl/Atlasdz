'use server';
import { NotificationReadInputSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { readAllNotifications, readNotification, SellerApiError } from '@/lib/api';
import { href, localeFrom } from '@/lib/i18n';
import { accessToken } from '@/lib/session';
import { trustedMutationOrigin } from '@/lib/security';
import type { ActionState } from '@/app/actions';

export async function readNotificationAction(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const input = NotificationReadInputSchema.safeParse({
    sellerOrderId: form.get('sellerOrderId'),
    version: Number(form.get('version')),
  });
  if (!input.success) return { error: 'invalid' };
  try {
    await readNotification(token, input.data);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/notifications');
  return {};
}

/** Opens the order behind a notification and marks it read (the order opens even if that fails). */
export async function openNotificationAction(form: FormData): Promise<void> {
  const locale = localeFrom(String(form.get('lang') ?? ''));
  const input = NotificationReadInputSchema.safeParse({
    sellerOrderId: form.get('sellerOrderId'),
    version: Number(form.get('version')),
  });
  if (!input.success) redirect(href('/notifications', locale));
  const h = await headers();
  const token = await accessToken();
  if (
    token &&
    trustedMutationOrigin(process.env, h.get('origin'), h.get('host')) &&
    !form.get('read')
  )
    await readNotification(token, input.data).catch(() => undefined);
  revalidatePath('/notifications');
  redirect(href(`/orders/${input.data.sellerOrderId}`, locale));
}

/** « Tout marquer comme lu ». */
export async function readAllAction(_state: ActionState, form: FormData): Promise<ActionState> {
  void form;
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  try {
    await readAllNotifications(token);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/', 'layout');
  return {};
}
