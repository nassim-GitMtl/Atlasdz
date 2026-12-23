import type { ProductSummary } from './collections';

/** What a session's `request` does; the lists live on the account. */
export type AccountRequest = <T>(
  path: string,
  options?: { readonly method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; readonly body?: unknown },
) => Promise<T>;

interface AccountList {
  readonly id: string;
  readonly name: string;
}

/** Hearts stay on the phone; price alerts follow the lists of the account, under this name. */
export const ALERT_LIST = 'Favoris';
/** The API takes at most 200 products in a list. */
const LIST_MAX = 200;

type Listener = (item: ProductSummary, added: boolean) => void;
let listener: Listener | null = null;
/** A heart was tapped, on any screen. */
export const favoriteChanged = (item: ProductSummary, added: boolean) => listener?.(item, added);
export function onFavoriteChanged(next: Listener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

async function alertList(request: AccountRequest): Promise<AccountList> {
  const { items } = await request<{ items: AccountList[] }>('/api/v1/wishlists');
  return (
    items.find((list) => list.name === ALERT_LIST) ??
    request<AccountList>('/api/v1/wishlists', { method: 'POST', body: { name: ALERT_LIST } })
  );
}

/**
 * « Oui, prévenez-moi » (owner, 2026-12-23): the favorites go in a list of the account, the one
 * thing the API watches for price drops. Throws when that could not be done: nothing is promised.
 */
export async function followPrices(
  request: AccountRequest,
  slugs: readonly string[],
): Promise<void> {
  const list = await alertList(request);
  if (slugs.length > 0)
    await request(`/api/v1/wishlists/${list.id}/items`, {
      method: 'POST',
      body: { slugs: slugs.slice(0, LIST_MAX) },
    });
}

/** Later hearts keep that list up to date: added with the heart, taken out with it. */
export async function syncFavorite(
  request: AccountRequest,
  slug: string,
  added: boolean,
): Promise<void> {
  if (added) return followPrices(request, [slug]);
  const list = await alertList(request);
  await request(`/api/v1/wishlists/${list.id}/items/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}
