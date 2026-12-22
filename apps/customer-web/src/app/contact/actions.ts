'use server';
import { CreateContactInputSchema, SupportBodySchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { ContactApiError, createContact, sendContact, sendContactPhoto } from '@/lib/contact-api';
import { localizedHref, resolveLocale } from '@/lib/i18n';

export interface ContactState {
  readonly error?: 'invalid' | 'photo' | 'guest' | 'unavailable';
  readonly sent?: number;
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** A photo from the form, or null when none was chosen; 'bad' when it cannot be sent. */
function photoOf(form: FormData): File | null | 'bad' {
  const file = form.get('photo');
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > 5 * 1024 * 1024 || !PHOTO_TYPES.includes(file.type)) return 'bad';
  return file;
}

async function allowed() {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return null;
  return customerToken();
}

/** « Contactez-nous »: the first message opens the conversation with the team. */
export async function contactAction(_state: ContactState, form: FormData): Promise<ContactState> {
  const token = await allowed();
  if (!token) return { error: 'unavailable' };
  const order = UuidSchema.safeParse(form.get('sellerOrderId'));
  const input = CreateContactInputSchema.safeParse({
    topic: form.get('topic'),
    body: form.get('body'),
    ...(order.success ? { sellerOrderId: order.data } : {}),
  });
  const photo = photoOf(form);
  if (!input.success) return { error: 'invalid' };
  if (photo === 'bad') return { error: 'photo' };
  let id: string;
  try {
    id = (await createContact(token, input.data)).id;
  } catch (error) {
    return {
      error: error instanceof ContactApiError && error.reason === 'guest' ? 'guest' : 'unavailable',
    };
  }
  // The message is sent: a photo that fails does not turn into an error page.
  if (photo)
    await sendContactPhoto(token, id, await photo.arrayBuffer(), photo.type).catch(() => undefined);
  revalidatePath('/contact');
  redirect(localizedHref(`/contact/${id}`, resolveLocale(form.get('lang'))));
}

/** A reply in the conversation (text, photo or both). */
export async function contactReplyAction(
  _state: ContactState,
  form: FormData,
): Promise<ContactState> {
  const token = await allowed();
  const id = UuidSchema.safeParse(form.get('ticketId'));
  if (!token || !id.success) return { error: 'unavailable' };
  const body = SupportBodySchema.safeParse(form.get('body'));
  const photo = photoOf(form);
  if (photo === 'bad') return { error: 'photo' };
  if (!body.success && !photo) return { error: 'invalid' };
  try {
    if (body.success) await sendContact(token, id.data, body.data);
    if (photo) await sendContactPhoto(token, id.data, await photo.arrayBuffer(), photo.type);
  } catch {
    return { error: 'unavailable' };
  }
  revalidatePath(`/contact/${id.data}`);
  return { sent: Date.now() };
}
