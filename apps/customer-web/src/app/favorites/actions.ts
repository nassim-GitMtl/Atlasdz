'use server';
import { CatalogSlugSchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import {
  addToWishlist,
  createWishlist,
  deleteWishlist,
  dropFromWishlist,
  renameWishlist,
  shareWishlist,
} from '@/lib/wishlists-api';

export interface ListState {
  readonly error?: boolean;
  readonly done?: number;
}

async function signedIn(): Promise<string | null> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return null;
  return (await customerToken()) ?? null;
}

const text = (value: FormDataEntryValue | null) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

/** Product slugs sent by the form (one field per slug), invalid ones left out. */
const slugs = (form: FormData) =>
  form
    .getAll('slug')
    .filter((slug): slug is string => CatalogSlugSchema.safeParse(slug).success)
    .slice(0, 200);

/**
 * Adds products to a list (owner, 2026-12-18): an existing one (`list`) or a new one (`newName`).
 * Used by « Ajouter à une liste » and to copy the device's favorites into the account.
 */
export async function addToListAction(_state: ListState, form: FormData): Promise<ListState> {
  const token = await signedIn();
  const wanted = slugs(form);
  if (!token || wanted.length === 0) return { error: true };
  try {
    const existing = UuidSchema.safeParse(form.get('list'));
    const newName = text(form.get('newName'));
    const id = existing.success
      ? existing.data
      : newName
        ? (await createWishlist(token, newName.slice(0, 60))).id
        : null;
    if (!id) return { error: true };
    await addToWishlist(token, id, wanted);
  } catch {
    return { error: true };
  }
  revalidatePath('/favorites');
  return { done: Date.now() };
}

/** Rename, delete, share or stop sharing a list, or take a product out of it. */
export async function editListAction(_state: ListState, form: FormData): Promise<ListState> {
  const token = await signedIn();
  const id = UuidSchema.safeParse(form.get('list'));
  if (!token || !id.success) return { error: true };
  const intent = form.get('intent');
  try {
    if (intent === 'rename') {
      const name = text(form.get('name'));
      if (!name) return { error: true };
      await renameWishlist(token, id.data, name.slice(0, 60));
    } else if (intent === 'delete') await deleteWishlist(token, id.data);
    else if (intent === 'share') await shareWishlist(token, id.data, true);
    else if (intent === 'unshare') await shareWishlist(token, id.data, false);
    else if (intent === 'drop') {
      const slug = CatalogSlugSchema.safeParse(form.get('slug'));
      if (!slug.success) return { error: true };
      await dropFromWishlist(token, id.data, slug.data);
    } else return { error: true };
  } catch {
    return { error: true };
  }
  revalidatePath('/favorites');
  return { done: Date.now() };
}
