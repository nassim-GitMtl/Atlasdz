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
export async function followAction(state: FollowState, form: FormData): Promise<FollowState> {
  // A refusal keeps what the button last showed for sure (the screen changed before the answer).
  const refused = (error: NonNullable<FollowState['error']>): FollowState => ({ ...state, error });
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host')))
    return refused('unavailable');
  const token = await customerToken();
  if (!token) return refused('auth');
  const slug = CatalogSlugSchema.safeParse(form.get('shop'));
  if (!slug.success) return refused('unavailable');
  const on = form.get('follow') === '1';
  try {
    const result = await setFollow(token, slug.data, on);
    revalidatePath(`/store/${slug.data}`);
    revalidatePath('/following');
    return { following: result.following };
  } catch {
    return refused('unavailable');
  }
}
