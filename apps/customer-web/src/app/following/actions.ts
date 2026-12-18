'use server';
import { CatalogSlugSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { customerToken } from '@/lib/cart-api';
import { customerTrustedOrigin } from '@/lib/customer-security';
import { setFollow } from '@/lib/follows-api';

export interface FollowState {
  readonly following?: boolean;
  readonly error?: 'auth' | 'unavailable';
}

/** « Suivre » / « Ne plus suivre » a shop (owner, 2026-12-18). */
export async function followAction(_state: FollowState, form: FormData): Promise<FollowState> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host')))
    return { error: 'unavailable' };
  const token = await customerToken();
  if (!token) return { error: 'auth' };
  const slug = CatalogSlugSchema.safeParse(form.get('shop'));
  if (!slug.success) return { error: 'unavailable' };
  const on = form.get('follow') === '1';
  try {
    const result = await setFollow(token, slug.data, on);
    revalidatePath(`/store/${slug.data}`);
    revalidatePath('/following');
    return { following: result.following };
  } catch {
    return { error: 'unavailable' };
  }
}
