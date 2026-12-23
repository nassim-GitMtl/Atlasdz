import { api } from './api';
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

/** Counts a click on a sponsored product (best effort, never blocks opening it). */
export function countSponsoredClick(promotionId: string) {
  void api(`/api/v1/catalog/sponsored/${encodeURIComponent(promotionId)}/click`, {
    method: 'POST',
  }).catch(() => undefined);
}
