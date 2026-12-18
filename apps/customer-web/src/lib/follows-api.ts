import { z } from 'zod';
import { customerApiOrigin } from './customer-security';

/** A followed shop (owner, 2026-12-18): its newest products and what is new since last visit. */
const FollowSchema = z.object({
  shop: z.object({ slug: z.string(), name: z.string() }),
  followedAt: z.string(),
  newProducts: z.number(),
  promotions: z.number(),
  newest: z.array(z.string()),
});
export type Follow = z.infer<typeof FollowSchema>;

async function call<T>(
  path: string,
  schema: z.ZodType<T>,
  token: string | null,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
): Promise<T> {
  const response = await fetch(new URL(path, customerApiOrigin(process.env)), {
    method,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
    },
    ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}' }),
  });
  if (!response.ok) throw new Error(`follows ${response.status}`);
  return schema.parse(await response.json());
}

export const listFollows = (token: string) =>
  call('/api/v1/follows', z.object({ items: z.array(FollowSchema) }), token).then((d) => d.items);
export const markFollowsSeen = (token: string) =>
  call('/api/v1/follows/seen', z.object({ status: z.string() }), token, 'POST');
export const setFollow = (token: string, slug: string, on: boolean) =>
  call(
    `/api/v1/follows/${encodeURIComponent(slug)}`,
    z.object({ following: z.boolean() }),
    token,
    on ? 'PUT' : 'DELETE',
  );
export const followerCount = (slug: string) =>
  call(
    `/api/v1/catalog/sellers/${encodeURIComponent(slug)}/followers`,
    z.object({ count: z.number() }),
    null,
  )
    .then((d) => d.count)
    .catch(() => null);
