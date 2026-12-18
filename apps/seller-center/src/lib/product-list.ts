import type { ProductSubmission, SellerOffer } from '@atlas/contracts';

export type ProductListOffer = Pick<
  SellerOffer,
  'id' | 'productId' | 'status' | 'priceMinor' | 'availableQuantity' | 'rowVersion'
>;
export type ProductView = 'all' | 'sell' | 'review' | 'selling' | 'attention' | 'refused';

/** Catalogue approval and an approved offer with stock are different states; checkout has further coverage checks. */
export function productListing(submission: ProductSubmission, offers: readonly ProductListOffer[]) {
  const attached = submission.productId
    ? offers.filter((offer) => offer.productId === submission.productId)
    : [];
  const live = attached.find((offer) => offer.status === 'APPROVED' && offer.availableQuantity > 0);
  const pending = attached.find((offer) => offer.status === 'PENDING_REVIEW');
  const primary = live ?? pending ?? attached[0];
  const state =
    submission.status === 'PENDING_REVIEW'
      ? 'review'
      : submission.status === 'REJECTED'
        ? 'refused'
        : live
          ? 'selling'
          : pending
            ? 'offerReview'
            : attached.some((offer) => offer.status === 'APPROVED')
              ? 'outOfStock'
              : attached.some((offer) => offer.status === 'PAUSED')
                ? 'hidden'
                : attached.some((offer) => offer.status === 'SUSPENDED')
                  ? 'paused'
                  : attached.length
                    ? 'offerRejected'
                    : 'sell';
  const view: Exclude<ProductView, 'all'> =
    state === 'offerReview'
      ? 'review'
      : ['outOfStock', 'paused', 'hidden', 'offerRejected'].includes(state)
        ? 'attention'
        : (state as Exclude<ProductView, 'all'>);
  const prices = attached.map((offer) => offer.priceMinor);
  return {
    state,
    view,
    attached,
    primary,
    stock: attached.reduce((sum, offer) => sum + offer.availableQuantity, 0),
    minPrice: prices.length ? Math.min(...prices) : null,
    maxPrice: prices.length ? Math.max(...prices) : null,
  } as const;
}

export const normalizeProductSearch = (value: string) =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim();
