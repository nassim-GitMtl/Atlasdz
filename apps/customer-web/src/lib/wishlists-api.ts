import { z } from 'zod';
import { customerApiOrigin } from './customer-security';

/** A list on the account (owner, 2026-12-18): its products as slugs, newest first. */
const WishlistSchema = z.object({
  id: z.string(),
  name: z.string(),
  shareToken: z.string().nullable(),
  slugs: z.array(z.string()),
});
export type Wishlist = z.infer<typeof WishlistSchema>;

async function call<T>(
  path: string,
  schema: z.ZodType<T>,
  token: string | null,
  method: 'GET' | 'POST' | 'DELETE' = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(new URL(path, customerApiOrigin(process.env)), {
    method,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`wishlists ${response.status}`);
  if (response.status === 204) return schema.parse(null);
  return schema.parse(await response.json());
}

const base = (id: string) => `/api/v1/wishlists/${encodeURIComponent(id)}`;
export const listWishlists = (token: string) =>
  call('/api/v1/wishlists', z.object({ items: z.array(WishlistSchema) }), token).then(
    (data) => data.items,
  );
export const createWishlist = (token: string, name: string) =>
  call('/api/v1/wishlists', WishlistSchema, token, 'POST', { name });
export const renameWishlist = (token: string, id: string, name: string) =>
  call(base(id), WishlistSchema, token, 'POST', { name });
export const deleteWishlist = (token: string, id: string) =>
  call(base(id), z.null(), token, 'DELETE');
export const addToWishlist = (token: string, id: string, slugs: readonly string[]) =>
  call(`${base(id)}/items`, WishlistSchema, token, 'POST', { slugs });
export const dropFromWishlist = (token: string, id: string, slug: string) =>
  call(`${base(id)}/items/${encodeURIComponent(slug)}`, WishlistSchema, token, 'DELETE');
export const shareWishlist = (token: string, id: string, on: boolean) =>
  call(`${base(id)}/share`, WishlistSchema, token, on ? 'POST' : 'DELETE');

/** A shared list, by its link: name and products only. Null when the link is off. */
export const sharedWishlist = (shareToken: string) =>
  call(
    `/api/v1/catalog/wishlists/${encodeURIComponent(shareToken)}`,
    z.object({ name: z.string(), slugs: z.array(z.string()) }),
    null,
  ).catch(() => null);
