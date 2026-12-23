import { api, type RequestOptions } from './api';
import { readJson, removeJson, writeJson } from './local-store';
import type { CatalogProduct } from './types';
import { useRequest } from './use-request';

/** Where a shop's paid promotion can show in the app, as on the website. */
export type SponsoredPlacement = 'HOME' | 'PRODUCT' | 'CART';

export interface SponsoredItem {
  readonly promotionId: string;
  readonly product: CatalogProduct;
}

/**
 * The sponsored products of one placement (owner, 2026-12-23): the shops' paid promotions,
 * fetched with today's product data. Empty while no shop pays for the slot; never an error.
 */
export function useSponsored(placement: SponsoredPlacement, except?: string, enabled = true) {
  const params = new URLSearchParams({ placement });
  if (except) params.set('except', except);
  const key = params.toString();
  const request = useRequest(enabled ? `sponsored:${key}` : null, async () => {
    const list = await api<{ items: { promotionId: string; productSlug: string }[] }>(
      `/api/v1/catalog/sponsored?${key}`,
    ).catch(() => ({ items: [] }));
    const found = await Promise.all(
      list.items.map((item) =>
        api<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(item.productSlug)}`)
          .then((product): SponsoredItem => ({ promotionId: item.promotionId, product }))
          .catch(() => null),
      ),
    );
    return found.filter((item): item is SponsoredItem => item !== null);
  });
  return request.data ?? [];
}

/**
 * Sponsored clicks kept on the phone for the buyer's next order, as the website's cookie: ids
 * only, seven days, ten at most. The seller then sees which orders a promotion brought.
 */
const CLICKS = 'atlas.sponsoredClicks';
const WEEK = 7 * 86_400_000;
type KeptClick = { readonly id: string; readonly at: number };

async function keptClicks(now = Date.now()): Promise<KeptClick[]> {
  const list = await readJson<KeptClick[]>(CLICKS, []);
  return (Array.isArray(list) ? list : [])
    .filter((click) => typeof click?.id === 'string' && now - click.at < WEEK)
    .slice(-10);
}

/** Counts a click on a sponsored product and keeps it (best effort, never blocks opening it). */
export function countSponsoredClick(promotionId: string) {
  void api<{ clickId?: string }>(
    `/api/v1/catalog/sponsored/${encodeURIComponent(promotionId)}/click`,
    { method: 'POST' },
  )
    .then(async (body) => {
      const clickId = body?.clickId;
      if (typeof clickId !== 'string') return;
      const list = (await keptClicks()).filter((click) => click.id !== clickId);
      await writeJson(CLICKS, [...list, { id: clickId, at: Date.now() }].slice(-10));
    })
    .catch(() => undefined);
}

/**
 * After an order: the clicks kept in the last seven days credit the shops' promotions (the API
 * checks the order is the buyer's, under an hour old, and holds the promoted products).
 * Never blocks or fails the order.
 */
export async function creditSponsoredClicks(
  request: <T>(path: string, options?: RequestOptions) => Promise<T>,
  orderId: string,
) {
  try {
    const clickIds = (await keptClicks()).map((click) => click.id);
    if (clickIds.length === 0) return;
    await request(`/api/v1/catalog/sponsored/orders/${encodeURIComponent(orderId)}`, {
      method: 'POST',
      body: { clickIds },
    });
    await removeJson(CLICKS);
  } catch {
    // Best effort, as on the website.
  }
}
