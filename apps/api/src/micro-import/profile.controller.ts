import {
  AdminMicroImportProfileListSchema,
  MicroImportDetailsSchema,
  MicroImportProfileSchema,
  SafeApplicationError,
  UuidSchema,
} from '@atlas/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  getRequestPrincipal,
  RequirePermission,
  type AuthenticatedRequest,
} from '../auth/index.js';
import type { CorrelatedRequest } from '../http-types.js';
import { detectImage, MAX_IMAGE_BYTES, normalizeImage } from '../media/media.js';
import { RateLimited } from '../rate-limit/index.js';
import { SharedDatabasePool } from '../shared-database-pool.js';

type Request = AuthenticatedRequest & CorrelatedRequest;
const GLOBAL = { scope: { type: 'GLOBAL' as const }, minimumAssurance: 'MFA' as const };

function seller(req: Request) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'seller_user' || p.scope.type !== 'SELLER')
    throw new SafeApplicationError('FORBIDDEN');
  return { sellerId: p.scope.id, userId: p.userId };
}
function staff(req: Request) {
  const p = getRequestPrincipal(req);
  if (p.actorType !== 'staff') throw new SafeApplicationError('FORBIDDEN');
  return p.userId;
}
function invalid(path: string, reason = 'INVALID'): never {
  throw new SafeApplicationError('VALIDATION_FAILED', { fields: [{ path, reason }] });
}
function sellerIdParam(id: string) {
  if (!UuidSchema.safeParse(id).success) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
  return id;
}

interface ProfileRow {
  seller_id: string;
  card_number: string | null;
  tax_id: string | null;
  authorisation: string | null;
  bea_last4: string | null;
  has_photo: boolean;
  status: 'DRAFT' | 'PENDING' | 'VERIFIED' | 'REFUSED';
  reason: string | null;
  submitted_at: Date | null;
  decided_at: Date | null;
}
const columns = (p = '') => `${p}seller_id, ${p}card_number, ${p}tax_id, ${p}authorisation,
  ${p}bea_last4, ${p}card_photo IS NOT NULL AS has_photo, ${p}status, ${p}reason,
  ${p}submitted_at, ${p}decided_at`;
const COLUMNS = columns();

const view = (row: ProfileRow | undefined) =>
  MicroImportProfileSchema.parse(
    row
      ? {
          status: row.status,
          cardNumber: row.card_number,
          taxId: row.tax_id,
          authorisation: row.authorisation,
          beaLast4: row.bea_last4,
          hasPhoto: row.has_photo,
          reason: row.status === 'REFUSED' ? row.reason : null,
          submittedAt: row.submitted_at?.toISOString() ?? null,
          decidedAt: row.decided_at?.toISOString() ?? null,
        }
      : {
          status: 'NONE' as const,
          cardNumber: null,
          taxId: null,
          authorisation: null,
          beaLast4: null,
          hasPhoto: false,
          reason: null,
          submittedAt: null,
          decidedAt: null,
        },
  );

/**
 * Seller Center › Micro-importation (decree 25-170, owner 2026-12-20): the shop declares its
 * auto-entrepreneur card, NIF, ministry authorisation and BEA account, with a card photo that
 * only staff can open. Any change takes the badge off until staff check it again.
 */
@Controller('api/v1/seller/micro-import/profile')
export class SellerMicroImportProfileController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get()
  @RequirePermission('shop.profile.view')
  @RateLimited('authenticated', 'seller.micro_import.profile_read')
  public async read(@Req() req: Request) {
    const { rows } = await this.database.pool.query<ProfileRow>(
      `SELECT ${COLUMNS} FROM sellers.micro_import_profiles WHERE seller_id = $1`,
      [seller(req).sellerId],
    );
    return view(rows[0]);
  }

  /** Saves the details and sends them to staff (the card photo must be there already). */
  @Post()
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.micro_import.profile_write')
  public async submit(@Req() req: Request, @Body() body: unknown) {
    const parsed = MicroImportDetailsSchema.safeParse(body);
    if (!parsed.success) invalid(String(parsed.error.issues[0]?.path[0] ?? 'body'));
    const input = parsed.data;
    const actor = seller(req);
    const { rows } = await this.database.pool.query<ProfileRow>(
      `UPDATE sellers.micro_import_profiles
          SET card_number = $2, tax_id = $3, authorisation = $4, bea_last4 = $5,
              status = 'PENDING', reason = NULL, decided_by = NULL, decided_at = NULL,
              submitted_by = $6, submitted_at = clock_timestamp(), updated_at = clock_timestamp()
        WHERE seller_id = $1 AND card_photo IS NOT NULL
        RETURNING ${COLUMNS}`,
      [
        actor.sellerId,
        input.cardNumber,
        input.taxId,
        input.authorisation,
        input.beaLast4,
        actor.userId,
      ],
    );
    if (!rows[0]) invalid('cardPhoto', 'REQUIRED');
    return view(rows[0]);
  }

  /** The card photo (raw image body, at most 5 MiB), re-encoded without metadata. */
  @Post('photo')
  @HttpCode(200)
  @RequirePermission('shop.profile.manage', { minimumAssurance: 'MFA' })
  @RateLimited('authenticated', 'seller.micro_import.profile_photo')
  public async photo(@Req() req: Request) {
    const body: unknown = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0)
      throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    if (body.length > MAX_IMAGE_BYTES) throw new SafeApplicationError('PAYLOAD_TOO_LARGE');
    if (detectImage(body) === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    const image = await normalizeImage(body, 2_000_000);
    if (image === null) throw new SafeApplicationError('UNSUPPORTED_MEDIA_TYPE');
    // A new photo takes the badge off until staff check it again.
    const { rows } = await this.database.pool.query<ProfileRow>(
      `INSERT INTO sellers.micro_import_profiles (seller_id, card_photo) VALUES ($1, $2)
       ON CONFLICT (seller_id) DO UPDATE
         SET card_photo = EXCLUDED.card_photo, status = 'DRAFT', reason = NULL,
             decided_by = NULL, decided_at = NULL, updated_at = clock_timestamp()
       RETURNING ${COLUMNS}`,
      [seller(req).sellerId, image.large],
    );
    return view(rows[0]);
  }
}

/** Admin › Micro-importation: staff check the documents and verify or refuse. */
@Controller('api/v1/admin/micro-import/profiles')
export class AdminMicroImportProfilesController {
  public constructor(@Inject(SharedDatabasePool) private readonly database: SharedDatabasePool) {}

  @Get()
  @RequirePermission('admin.sellers.view', GLOBAL)
  @RateLimited('authenticated', 'admin.micro_import.profiles')
  public async list(@Req() req: Request) {
    staff(req);
    const { rows } = await this.database.pool.query<ProfileRow & { name: string; slug: string }>(
      `SELECT ${columns('p.')}, s.name, s.slug
         FROM sellers.micro_import_profiles p JOIN sellers.sellers s ON s.id = p.seller_id
        WHERE p.status <> 'DRAFT'
        ORDER BY (p.status = 'PENDING') DESC, p.submitted_at DESC
        LIMIT 200`,
    );
    return AdminMicroImportProfileListSchema.parse({
      items: rows.map((row) => ({
        sellerId: row.seller_id,
        name: row.name,
        slug: row.slug,
        ...view(row),
      })),
    });
  }

  @Get(':sellerId/photo')
  @RequirePermission('admin.sellers.view', GLOBAL)
  @RateLimited('authenticated', 'admin.micro_import.photo')
  public async photo(
    @Req() req: Request,
    @Param('sellerId') sellerId: string,
    @Res() response: Response,
  ): Promise<void> {
    staff(req);
    const { rows } = await this.database.pool.query<{ card_photo: Buffer }>(
      `SELECT card_photo FROM sellers.micro_import_profiles
        WHERE seller_id = $1 AND card_photo IS NOT NULL`,
      [sellerIdParam(sellerId)],
    );
    if (!rows[0]) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.end(rows[0].card_photo);
  }

  @Post(':sellerId/verify')
  @HttpCode(200)
  @RequirePermission('seller.approve', GLOBAL)
  @RateLimited('authenticated', 'admin.micro_import.decide')
  public async verify(@Req() req: Request, @Param('sellerId') sellerId: string) {
    await this.decide(req, sellerIdParam(sellerId), 'VERIFIED', null);
    return { sellerId, status: 'VERIFIED' };
  }

  @Post(':sellerId/refuse')
  @HttpCode(200)
  @RequirePermission('seller.approve', GLOBAL)
  @RateLimited('authenticated', 'admin.micro_import.decide')
  public async refuse(
    @Req() req: Request,
    @Param('sellerId') sellerId: string,
    @Body() body: unknown,
  ) {
    const input = (typeof body === 'object' && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    if (Object.keys(input).some((key) => key !== 'reason')) invalid('body');
    const reason = typeof input['reason'] === 'string' ? input['reason'].trim() : '';
    if (reason.length < 3 || reason.length > 500) invalid('reason');
    await this.decide(req, sellerIdParam(sellerId), 'REFUSED', reason);
    return { sellerId, status: 'REFUSED' };
  }

  /** Only a profile waiting for staff can be decided; the decision is audited. */
  private async decide(
    req: Request,
    sellerId: string,
    status: 'VERIFIED' | 'REFUSED',
    reason: string | null,
  ) {
    const staffId = staff(req);
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const { rowCount } = await client.query(
        `UPDATE sellers.micro_import_profiles
            SET status = $2, reason = $3, decided_by = $4, decided_at = clock_timestamp(),
                updated_at = clock_timestamp()
          WHERE seller_id = $1 AND status = 'PENDING'`,
        [sellerId, status, reason, staffId],
      );
      if (rowCount !== 1) throw new SafeApplicationError('RESOURCE_NOT_FOUND');
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
            correlation_id, after_data)
         VALUES ('staff', $1, '{"type":"GLOBAL"}', $2, 'SUCCEEDED', 'seller', $3, $4, $5)`,
        [
          staffId,
          status === 'VERIFIED' ? 'seller.micro_import_verified' : 'seller.micro_import_refused',
          sellerId,
          req.correlationId,
          JSON.stringify({ status, reason }),
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
