import {
  ONBOARDING_PRODUCTS_TARGET,
  ONBOARDING_SHOP_DESCRIPTION_MIN,
  ONBOARDING_STEPS,
  PRODUCT_DESCRIPTION_MIN,
  SafeApplicationError,
  type Onboarding,
  type OnboardingStep,
} from '@atlas/contracts';
import { Controller, Get, Inject, Injectable, Req } from '@nestjs/common';
import type { Pool } from 'pg';

import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

/**
 * Shop set-up progress (owner, 2026-12-11), read from the shop's own data each time: approval,
 * profile, legal details, delivery, products on sale and complete product
 * pages (brand, model, 80-character descriptions). Old shops see it too until all is done.
 */
@Injectable()
export class OnboardingService {
  private readonly pool: Pool;
  public constructor(@Inject(SharedDatabasePool) database: SharedDatabasePool) {
    this.pool = database.pool;
  }

  public async progress(sellerId: string): Promise<Onboarding> {
    const result = await this.pool.query<{
      approved: boolean;
      profile: boolean;
      legal: boolean;
      delivery: boolean;
      on_sale: number;
      incomplete: number;
      fix_submission_id: string | null;
    }>(
      `WITH own AS (
         -- Each product once: its latest approved version, unless a change is waiting
         -- (a change already sent counts as handled while staff review it).
         SELECT s.id AS submission_id, p.specs, p.description_fr, p.description_ar
         FROM catalog.product_submissions s
         JOIN catalog.products p ON p.id = s.product_id
         WHERE s.seller_id = $1 AND s.status = 'APPROVED'
           AND NOT EXISTS (SELECT 1 FROM catalog.product_submissions n
             WHERE n.revision_of_submission_id = s.id
               AND n.status IN ('PENDING_REVIEW', 'APPROVED'))
       ), missing AS (
         SELECT submission_id FROM own
         WHERE NOT (specs @> '[{"key":"brand"}]'::jsonb AND specs @> '[{"key":"model"}]'::jsonb)
            OR char_length(btrim(description_fr)) < $2
            OR char_length(btrim(description_ar)) < $2
       )
       SELECT s.status = 'APPROVED' AS approved,
         (s.logo_url IS NOT NULL
           AND char_length(btrim(s.description_fr)) >= $3
           AND char_length(btrim(s.description_ar)) >= $3) AS profile,
         (s.register_number IS NOT NULL AND s.legal_address IS NOT NULL) AS legal,
         (EXISTS (SELECT 1 FROM sellers.courier_accounts a WHERE a.seller_id = s.id)
           OR EXISTS (SELECT 1 FROM sellers.wilaya_delivery_rates r
             WHERE r.seller_id = s.id AND r.enabled)
           OR EXISTS (SELECT 1 FROM sellers.delivery_rates r
             WHERE r.seller_id = s.id AND r.enabled)) AS delivery,
         (SELECT count(DISTINCT o.product_id)::int FROM offers.offers o
           WHERE o.seller_id = s.id AND o.status = 'APPROVED' AND o.available_quantity > 0) AS on_sale,
         (SELECT count(*)::int FROM missing) AS incomplete,
         (SELECT submission_id FROM missing ORDER BY submission_id LIMIT 1) AS fix_submission_id
       FROM sellers.sellers s WHERE s.id = $1`,
      [sellerId, PRODUCT_DESCRIPTION_MIN, ONBOARDING_SHOP_DESCRIPTION_MIN],
    );
    const row = result.rows[0];
    if (!row) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    const done: Record<(typeof ONBOARDING_STEPS)[number], boolean> = {
      APPROVED: row.approved,
      PROFILE: row.profile,
      LEGAL: row.legal,
      DELIVERY: row.delivery,
      PRODUCTS: row.on_sale >= ONBOARDING_PRODUCTS_TARGET,
      // Nothing to complete once the shop has products and all carry brand, model and texts.
      DETAILS: row.on_sale > 0 && row.incomplete === 0,
    };
    const steps: OnboardingStep[] = ONBOARDING_STEPS.map((key) => ({
      key,
      done: done[key],
      ...(key === 'PRODUCTS' ? { count: row.on_sale } : {}),
      ...(key === 'DETAILS'
        ? { count: row.incomplete, fixSubmissionId: row.fix_submission_id }
        : {}),
    }));
    return {
      steps,
      done: steps.filter((step) => step.done).length,
      total: steps.length,
    };
  }
}

@Controller('api/v1/seller/onboarding')
export class SellerOnboardingController {
  public constructor(@Inject(OnboardingService) private readonly onboarding: OnboardingService) {}

  @Get()
  @RequirePermission('shop.profile.view')
  @RateLimited('authenticated', 'seller.onboarding.read')
  public async read(@Req() req: AuthenticatedRequest) {
    const p = getRequestPrincipal(req);
    if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
      throw new SafeApplicationError('FORBIDDEN');
    return this.onboarding.progress(p.scope.id);
  }
}
