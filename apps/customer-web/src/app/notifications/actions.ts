'use server';
import { NotificationReadInputSchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import {
  readAllInbox,
  readAllNotifications,
  readInboxItem,
  readNotification,
} from '@/lib/orders-api';
import { inboxHref } from '@/lib/inbox-path';
import { localizedHref, resolveLocale } from '@/lib/i18n';

export async function readNotificationAction(
  _state: { error?: boolean; saved?: boolean },
  form: FormData,
): Promise<{ error?: boolean; saved?: boolean }> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  const input = NotificationReadInputSchema.safeParse({
    sellerOrderId: form.get('sellerOrderId'),
    version: Number(form.get('version')),
  });
  if (!token || !input.success) return { error: true };
  try {
    await readNotification(token, input.data);
  } catch {
    return { error: true };
  }
  revalidatePath('/notifications');
  return { saved: true };
}

/** Opens the order behind a notification and marks it read (the order opens even if that fails). */
export async function openNotificationAction(form: FormData): Promise<void> {
  const locale = resolveLocale(String(form.get('lang') ?? ''));
  const orderId = UuidSchema.safeParse(form.get('orderId'));
  const input = NotificationReadInputSchema.safeParse({
    sellerOrderId: form.get('sellerOrderId'),
    version: Number(form.get('version')),
  });
  if (!orderId.success || !input.success) redirect(localizedHref('/notifications', locale));
  const h = await headers();
  const token = await customerToken();
  if (
    token &&
    customerTrustedOrigin(process.env, h.get('origin'), h.get('host')) &&
    !form.get('read')
  )
    await readNotification(token, input.data).catch(() => undefined);
  revalidatePath('/notifications');
  redirect(localizedHref(`/orders/${orderId.data}`, locale));
}

/** « Tout marquer comme lu ». */
export async function readAllAction(
  _state: { error?: boolean; saved?: boolean },
  form: FormData,
): Promise<{ error?: boolean; saved?: boolean }> {
  void form;
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return { error: true };
  const token = await customerToken();
  if (!token) return { error: true };
  const [orders, inbox] = await Promise.allSettled([
    readAllNotifications(token),
    readAllInbox(token),
  ]);
  if (orders.status === 'rejected' && inbox.status === 'rejected') return { error: true };
  revalidatePath('/', 'layout');
  return { saved: true };
}

/** Opens what an inbox line is about and marks it read (it opens even if that fails). */
export async function openInboxAction(form: FormData): Promise<void> {
  const locale = resolveLocale(String(form.get('lang') ?? ''));
  const id = UuidSchema.safeParse(form.get('id'));
  const target = inboxHref(form.get('path'));
  const h = await headers();
  const token = await customerToken();
  if (
    id.success &&
    token &&
    customerTrustedOrigin(process.env, h.get('origin'), h.get('host')) &&
    !form.get('read')
  )
    await readInboxItem(token, id.data).catch(() => undefined);
  revalidatePath('/', 'layout');
  redirect(localizedHref(target ?? '/notifications', locale));
}
