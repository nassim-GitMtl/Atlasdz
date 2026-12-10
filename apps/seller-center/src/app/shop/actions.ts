'use server';

import { SubmitShopProfileInputSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { changeSellerLogo } from '@/lib/auth';
import { cancelShopProfile, SellerApiError, submitShopProfile } from '@/lib/api';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface ShopState {
  readonly error?: 'csrf' | 'unauthorized' | 'forbidden' | 'invalid' | 'logo' | 'unavailable';
  readonly done?: 'sent' | 'cancelled';
}

async function signedIn(): Promise<string | null> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return null;
  return (await accessToken()) ?? null;
}
const failure = (error: unknown): ShopState => ({
  error:
    error instanceof SellerApiError && (error.code === 'unauthorized' || error.code === 'forbidden')
      ? error.code
      : 'unavailable',
});

/** Ma boutique: sends the name, descriptions and logo for staff approval. */
export async function saveShopAction(_state: ShopState, form: FormData): Promise<ShopState> {
  const token = await signedIn();
  if (!token) return { error: 'csrf' };
  const removeLogo = form.get('removeLogo') === '1';
  const en = String(form.get('descriptionEn') ?? '').trim();
  const input = SubmitShopProfileInputSchema.safeParse({
    name: form.get('name'),
    description: {
      fr: form.get('descriptionFr'),
      ar: form.get('descriptionAr'),
      ...(en ? { en } : {}),
    },
    ...(removeLogo ? { removeLogo: true } : {}),
  });
  if (!input.success) return { error: 'invalid' };
  const file = form.get('logo');
  const hasFile = file instanceof File && file.size > 0;
  if (
    hasFile &&
    (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
  )
    return { error: 'logo' };
  try {
    await submitShopProfile(token, input.data);
  } catch (error) {
    return failure(error);
  }
  if (hasFile && !removeLogo) {
    const result = await changeSellerLogo(token, {
      bytes: await file.arrayBuffer(),
      contentType: file.type,
    });
    if (result === 'invalid') return { error: 'logo' };
    if (result !== 'ok') return { error: result };
  }
  revalidatePath('/shop');
  return { done: 'sent' };
}

export async function cancelShopAction(_state: ShopState): Promise<ShopState> {
  const token = await signedIn();
  if (!token) return { error: 'csrf' };
  try {
    await cancelShopProfile(token);
  } catch (error) {
    return failure(error);
  }
  revalidatePath('/shop');
  return { done: 'cancelled' };
}
