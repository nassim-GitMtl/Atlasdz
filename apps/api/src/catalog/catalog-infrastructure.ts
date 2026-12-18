import { PostgresCatalogRepository } from '@atlas/catalog';
import { Inject, Injectable } from '@nestjs/common';

import { SharedDatabasePool } from '../shared-database-pool.js';

export const CATALOG_REPOSITORY = Symbol('atlas.catalog.repository');
export type CatalogRepositoryPort = Pick<
  PostgresCatalogRepository,
  | 'listProducts'
  | 'listCategories'
  | 'getProduct'
  | 'getSeller'
  | 'createOffer'
  | 'getSellerOffer'
  | 'updateOffer'
  | 'setOfferVisibility'
  | 'removeProduct'
  | 'approveOffer'
  | 'rejectOffer'
  | 'listSellerOffers'
  | 'listPendingOffers'
  | 'listProductCategories'
  | 'listOfferProducts'
  | 'listSellerProducts'
  | 'sellsOrProposed'
  | 'isPublicProduct'
  | 'listProductSubmissions'
  | 'getProductSubmission'
  | 'listPendingProducts'
  | 'listReviewHistory'
  | 'getReviewSubmission'
  | 'submitProduct'
  | 'reviewProduct'
  | 'staffEditProduct'
  | 'autoApproveSubmission'
  | 'findOffer'
  | 'getModerationSettings'
  | 'setAutoApprove'
>;

@Injectable()
export class CatalogInfrastructure {
  public readonly repository: PostgresCatalogRepository;

  public constructor(@Inject(SharedDatabasePool) database: SharedDatabasePool) {
    const pool = database.pool;
    this.repository = new PostgresCatalogRepository(pool);
  }
}
