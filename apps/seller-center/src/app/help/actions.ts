'use server';
import { CreateTeamTicketInputSchema, UuidSchema } from '@atlas/contracts';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { closeTeamTicket, createTeamTicket, sendTeamTicket, sendTeamTicketPhoto } from '@/lib/api';
import { href, localeFrom } from '@/lib/i18n';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface TicketState {
  readonly error?: 'invalid' | 'photo' | 'unavailable';
  readonly sent?: number;
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

async function allowed() {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return null;
  return accessToken();
}

/** A photo from the form, or null when none was chosen; 'bad' when it cannot be sent. */
function photoOf(form: FormData): File | null | 'bad' {
  const file = form.get('photo');
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > 5 * 1024 * 1024 || !PHOTO_TYPES.includes(file.type)) return 'bad';
  return file;
}

const pathFor = (staff: boolean, id?: string) =>
  `${staff ? '/admin/help' : '/help'}${id ? `/${id}` : ''}`;

/** A new request (shop), or a message the team starts to a shop (sellerId). */
export async function createTicketAction(
  _state: TicketState,
  form: FormData,
): Promise<TicketState> {
  const token = await allowed();
  if (!token) return { error: 'unavailable' };
  const staff = form.get('side') === 'staff';
  const input = CreateTeamTicketInputSchema.safeParse({
    topic: form.get('topic'),
    subject: form.get('subject'),
    body: form.get('body'),
  });
  const seller = UuidSchema.safeParse(form.get('sellerId'));
  const photo = photoOf(form);
  if (!input.success || (staff && !seller.success)) return { error: 'invalid' };
  if (photo === 'bad') return { error: 'photo' };
  let id: string;
  try {
    const ticket = await createTeamTicket(
      token,
      staff && seller.success ? { ...input.data, sellerId: seller.data } : input.data,
      staff,
    );
    id = ticket.id;
  } catch {
    return { error: 'unavailable' };
  }
  // The request exists: a photo that fails does not turn into an error page.
  if (photo)
    await sendTeamTicketPhoto(token, id, await photo.arrayBuffer(), photo.type, staff).catch(
      () => undefined,
    );
  revalidatePath(pathFor(staff));
  redirect(href(pathFor(staff, id), localeFrom(String(form.get('lang') ?? ''))));
}

/** A message (text, photo or both) in a request. */
export async function sendTicketAction(_state: TicketState, form: FormData): Promise<TicketState> {
  const token = await allowed();
  if (!token) return { error: 'unavailable' };
  const staff = form.get('side') === 'staff';
  const id = UuidSchema.safeParse(form.get('ticketId'));
  const text = String(form.get('body') ?? '').trim();
  const photo = photoOf(form);
  if (!id.success || (!text && !photo) || text.length > 2000) return { error: 'invalid' };
  if (photo === 'bad') return { error: 'photo' };
  try {
    if (text) await sendTeamTicket(token, id.data, text, staff);
    if (photo) {
      const sent = await sendTeamTicketPhoto(
        token,
        id.data,
        await photo.arrayBuffer(),
        photo.type,
        staff,
      );
      if (sent !== 'ok') return { error: sent === 'invalid' ? 'photo' : 'unavailable' };
    }
  } catch {
    return { error: 'unavailable' };
  }
  revalidatePath(pathFor(staff, id.data));
  revalidatePath(pathFor(staff));
  return { sent: Date.now() };
}

export async function closeTicketAction(_state: TicketState, form: FormData): Promise<TicketState> {
  const token = await allowed();
  if (!token) return { error: 'unavailable' };
  const staff = form.get('side') === 'staff';
  const id = UuidSchema.safeParse(form.get('ticketId'));
  if (!id.success) return { error: 'invalid' };
  try {
    await closeTeamTicket(token, id.data, staff);
  } catch {
    return { error: 'unavailable' };
  }
  revalidatePath(pathFor(staff, id.data));
  revalidatePath(pathFor(staff));
  return { sent: Date.now() };
}
