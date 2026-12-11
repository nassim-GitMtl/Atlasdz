import { randomUUID } from 'node:crypto';
import type { AdminProfileChange, ShopProfile, SubmitShopProfileInput } from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';
import { deleteMediaFiles, type MediaStore } from '../media/media.js';

export const SHOP_PROFILE = Symbol('atlas.shop-profile');

export class ShopProfileError extends Error {
  public constructor(public readonly code: 'NOT_FOUND' | 'NOT_APPROVED') {
    super(code);
  }
}

interface SellerRow {
  name: string;
  description_fr: string;
  description_ar: string;
  description_en: string | null;
  logo_url: string | null;
}
interface ChangeRow extends SellerRow {
  id: string;
  seller_id: string;
  logo_action: 'KEEP' | 'REPLACE' | 'REMOVE';
  submitted_at: Date;
}

const profileOf = (row: SellerRow) => ({
  name: row.name,
  description: {
    fr: row.description_fr,
    ar: row.description_ar,
    ...(row.description_en ? { en: row.description_en } : {}),
  },
  logoUrl: row.logo_url,
});

/**
 * Shop profile changes (approved 2026-12-09): a shop edits its name, descriptions and logo;
 * the shop page keeps the current version until staff approve. A new logo is stored at once but
 * linked nowhere public until then; refused, cancelled or replaced, it is deleted.
 */
export class ShopProfileService {
  public constructor(
    private readonly pool: Pool,
    /** Photo storage (absent without media: logo changes are refused). */
    private readonly store: MediaStore | null,
  ) {}

  private async seller(db: Pool | PoolClient, sellerId: string, lock = false) {
    const { rows } = await db.query<SellerRow & { status: string }>(
      `SELECT name, description_fr, description_ar, description_en, logo_url, status
         FROM sellers.sellers WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
      [sellerId],
    );
    return rows[0] ?? null;
  }

  private async pending(db: Pool | PoolClient, sellerId: string, lock = false) {
    const { rows } = await db.query<ChangeRow>(
      `SELECT id, seller_id, name, description_fr, description_ar, description_en, logo_url,
              logo_action, submitted_at
         FROM sellers.profile_changes WHERE seller_id = $1 AND status = 'PENDING'
         ${lock ? 'FOR UPDATE' : ''}`,
      [sellerId],
    );
    return rows[0] ?? null;
  }

  public async view(sellerId: string): Promise<ShopProfile> {
    const seller = await this.seller(this.pool, sellerId);
    if (!seller) throw new ShopProfileError('NOT_FOUND');
    const pending = await this.pending(this.pool, sellerId);
    const { rows } = await this.pool.query<{
      status: 'APPROVED' | 'REFUSED' | 'CANCELLED';
      reason: string | null;
      decided_at: Date;
    }>(
      `SELECT status, reason, decided_at FROM sellers.profile_changes
        WHERE seller_id = $1 AND status <> 'PENDING' ORDER BY decided_at DESC LIMIT 1`,
      [sellerId],
    );
    const last = rows[0];
    return {
      current: profileOf(seller),
      pending: pending
        ? {
            id: pending.id,
            ...profileOf({
              ...pending,
              logo_url:
                pending.logo_action === 'REPLACE'
                  ? pending.logo_url
                  : pending.logo_action === 'REMOVE'
                    ? null
                    : seller.logo_url,
            }),
            logoAction: pending.logo_action,
            submittedAt: pending.submitted_at.toISOString(),
          }
        : null,
      // A newer submission hides the earlier decision.
      last:
        last && !pending
          ? { status: last.status, reason: last.reason, decidedAt: last.decided_at.toISOString() }
          : null,
    };
  }

  /** The waiting change, created from the current profile when there is none. */
  private async ensurePending(client: PoolClient, sellerId: string, userId: string) {
    const existing = await this.pending(client, sellerId, true);
    if (existing) return existing;
    const seller = await this.seller(client, sellerId);
    if (!seller) throw new ShopProfileError('NOT_FOUND');
    if (seller.status !== 'APPROVED') throw new ShopProfileError('NOT_APPROVED');
    const { rows } = await client.query<ChangeRow>(
      `INSERT INTO sellers.profile_changes
         (seller_id, name, description_fr, description_ar, description_en, submitted_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, seller_id, name, description_fr, description_ar, description_en, logo_url,
                 logo_action, submitted_at`,
      [
        sellerId,
        seller.name,
        seller.description_fr,
        seller.description_ar,
        seller.description_en,
        userId,
      ],
    );
    const row = rows[0];
    if (!row) throw new ShopProfileError('NOT_FOUND');
    return row;
  }

  private async tx<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Sends (or updates) the change for staff; the logo part stays as it was asked. */
  public async submit(sellerId: string, userId: string, input: SubmitShopProfileInput) {
    // A shop waiting for approval is not public yet: its presentation is saved directly, and
    // staff read it when they approve the shop (short sign-up, owner, 2026-12-11).
    const waiting = await this.tx(async (client) => {
      const seller = await this.seller(client, sellerId, true);
      if (!seller) throw new ShopProfileError('NOT_FOUND');
      if (seller.status !== 'PENDING_REVIEW') return false;
      await client.query(
        `UPDATE sellers.sellers SET name = $2, description_fr = $3, description_ar = $4,
           description_en = $5, row_version = row_version + 1 WHERE id = $1`,
        [
          sellerId,
          input.name.trim(),
          input.description.fr.trim(),
          input.description.ar.trim(),
          input.description.en?.trim() || null,
        ],
      );
      return true;
    });
    if (waiting) return this.view(sellerId);
    const dropped = await this.tx(async (client) => {
      const change = await this.ensurePending(client, sellerId, userId);
      const removing = input.removeLogo === true;
      await client.query(
        `UPDATE sellers.profile_changes SET name = $2, description_fr = $3, description_ar = $4,
           description_en = $5, submitted_by = $6, submitted_at = clock_timestamp(),
           logo_action = CASE WHEN $7 THEN 'REMOVE' ELSE logo_action END,
           logo_url = CASE WHEN $7 THEN NULL ELSE logo_url END
         WHERE id = $1`,
        [
          change.id,
          input.name.trim(),
          input.description.fr.trim(),
          input.description.ar.trim(),
          input.description.en?.trim() || null,
          userId,
          removing,
        ],
      );
      return removing ? change.logo_url : null;
    });
    if (this.store) await deleteMediaFiles(this.store, dropped).catch(() => undefined);
    return this.view(sellerId);
  }

  /** A new logo (already normalized WebP) for the waiting change; not public until approved. */
  public async proposeLogo(sellerId: string, userId: string, bytes: Buffer) {
    if (!this.store) throw new ShopProfileError('NOT_FOUND');
    const file = `${randomUUID()}.webp`;
    await this.store.put(file, bytes);
    let replaced: string | null;
    try {
      replaced = await this.tx(async (client) => {
        // A shop waiting for approval sets its logo directly (not public yet).
        const seller = await this.seller(client, sellerId, true);
        if (seller?.status === 'PENDING_REVIEW') {
          await client.query(`UPDATE sellers.sellers SET logo_url = $2 WHERE id = $1`, [
            sellerId,
            `/media/${file}`,
          ]);
          return seller.logo_url;
        }
        const change = await this.ensurePending(client, sellerId, userId);
        await client.query(
          `UPDATE sellers.profile_changes SET logo_action = 'REPLACE', logo_url = $2,
             submitted_at = clock_timestamp() WHERE id = $1`,
          [change.id, `/media/${file}`],
        );
        return change.logo_url;
      });
    } catch (error) {
      await this.store.remove(file).catch(() => undefined);
      throw error;
    }
    await deleteMediaFiles(this.store, replaced).catch(() => undefined);
    return `/media/${file}`;
  }

  /** Asks staff to take the logo off. */
  public async proposeLogoRemoval(sellerId: string, userId: string) {
    const dropped = await this.tx(async (client) => {
      const change = await this.ensurePending(client, sellerId, userId);
      await client.query(
        `UPDATE sellers.profile_changes SET logo_action = 'REMOVE', logo_url = NULL,
           submitted_at = clock_timestamp() WHERE id = $1`,
        [change.id],
      );
      return change.logo_url;
    });
    if (this.store) await deleteMediaFiles(this.store, dropped).catch(() => undefined);
  }

  /** The shop withdraws its waiting change. */
  public async cancel(sellerId: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ logo_url: string | null }>(
      `UPDATE sellers.profile_changes SET status = 'CANCELLED', decided_at = clock_timestamp()
        WHERE seller_id = $1 AND status = 'PENDING' RETURNING logo_url`,
      [sellerId],
    );
    const row = rows[0];
    if (!row) return false;
    if (this.store) await deleteMediaFiles(this.store, row.logo_url).catch(() => undefined);
    return true;
  }

  /** Staff queue: oldest first, with what customers see now. */
  public async queue(): Promise<AdminProfileChange[]> {
    const { rows } = await this.pool.query<
      ChangeRow & {
        slug: string;
        current_name: string;
        current_fr: string;
        current_ar: string;
        current_en: string | null;
        current_logo: string | null;
      }
    >(
      `SELECT c.id, c.seller_id, c.name, c.description_fr, c.description_ar, c.description_en,
              c.logo_url, c.logo_action, c.submitted_at, s.slug, s.name AS current_name,
              s.description_fr AS current_fr, s.description_ar AS current_ar,
              s.description_en AS current_en, s.logo_url AS current_logo
         FROM sellers.profile_changes c JOIN sellers.sellers s ON s.id = c.seller_id
        WHERE c.status = 'PENDING' ORDER BY c.submitted_at LIMIT 200`,
    );
    return rows.map((row) => ({
      id: row.id,
      sellerId: row.seller_id,
      sellerSlug: row.slug,
      submittedAt: row.submitted_at.toISOString(),
      current: profileOf({
        name: row.current_name,
        description_fr: row.current_fr,
        description_ar: row.current_ar,
        description_en: row.current_en,
        logo_url: row.current_logo,
      }),
      proposed: profileOf({
        ...row,
        logo_url:
          row.logo_action === 'REPLACE'
            ? row.logo_url
            : row.logo_action === 'REMOVE'
              ? null
              : row.current_logo,
      }),
      logoAction: row.logo_action,
    }));
  }

  /** Publishes the change: name, descriptions and logo at once. */
  public async approve(id: string, staffId: string, correlationId: string) {
    const oldLogo = await this.tx(async (client) => {
      const { rows } = await client.query<ChangeRow>(
        `SELECT id, seller_id, name, description_fr, description_ar, description_en, logo_url,
                logo_action, submitted_at
           FROM sellers.profile_changes WHERE id = $1 AND status = 'PENDING' FOR UPDATE`,
        [id],
      );
      const change = rows[0];
      if (!change) throw new ShopProfileError('NOT_FOUND');
      const seller = await this.seller(client, change.seller_id, true);
      if (!seller) throw new ShopProfileError('NOT_FOUND');
      const logo =
        change.logo_action === 'REPLACE'
          ? change.logo_url
          : change.logo_action === 'REMOVE'
            ? null
            : seller.logo_url;
      await client.query(
        `UPDATE sellers.sellers SET name = $2, description_fr = $3, description_ar = $4,
           description_en = $5, logo_url = $6 WHERE id = $1`,
        [
          change.seller_id,
          change.name,
          change.description_fr,
          change.description_ar,
          change.description_en,
          logo,
        ],
      );
      await client.query(
        `UPDATE sellers.profile_changes SET status = 'APPROVED', decided_by = $2,
           decided_at = clock_timestamp() WHERE id = $1`,
        [id, staffId],
      );
      await this.audit(
        client,
        staffId,
        'seller.profile_approved',
        change.seller_id,
        correlationId,
        {
          before: profileOf(seller),
          after: profileOf({ ...change, logo_url: logo }),
        },
      );
      return change.logo_action === 'KEEP' ? null : seller.logo_url;
    });
    if (this.store) await deleteMediaFiles(this.store, oldLogo).catch(() => undefined);
  }

  /** Keeps the shop page as it is; the shop sees the reason. */
  public async refuse(id: string, staffId: string, reason: string, correlationId: string) {
    const dropped = await this.tx(async (client) => {
      const { rows } = await client.query<{ seller_id: string; logo_url: string | null }>(
        `UPDATE sellers.profile_changes SET status = 'REFUSED', reason = $3, decided_by = $2,
           decided_at = clock_timestamp() WHERE id = $1 AND status = 'PENDING'
         RETURNING seller_id, logo_url`,
        [id, staffId, reason.trim()],
      );
      const row = rows[0];
      if (!row) throw new ShopProfileError('NOT_FOUND');
      await this.audit(client, staffId, 'seller.profile_refused', row.seller_id, correlationId, {
        reason: reason.trim(),
      });
      return row.logo_url;
    });
    if (this.store) await deleteMediaFiles(this.store, dropped).catch(() => undefined);
  }

  private async audit(
    client: PoolClient,
    staffId: string,
    action: string,
    sellerId: string,
    correlationId: string,
    after: object,
  ) {
    await client.query(
      `INSERT INTO platform.audit_events
         (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
          correlation_id, after_data)
       VALUES ('staff', $1, '{"type":"GLOBAL"}', $2, 'SUCCEEDED', 'seller', $3, $4, $5)`,
      [staffId, action, sellerId, correlationId, JSON.stringify(after)],
    );
  }
}
