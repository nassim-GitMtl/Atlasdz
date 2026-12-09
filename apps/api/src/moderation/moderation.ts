import type {
  AdminContentReport,
  BlockInput,
  ContentKind,
  ContentReason,
  DecideContentInput,
  HiddenContent,
  ReportContentInput,
} from '@atlas/contracts';
import type { Pool, PoolClient } from 'pg';

export const MODERATION = Symbol('atlas.moderation');

export class ModerationError extends Error {
  public constructor(public readonly code: 'NOT_FOUND' | 'OWN_CONTENT' | 'NOT_REMOVABLE') {
    super(code);
  }
}

const iso = (value: Date) => value.toISOString();

/**
 * Each reported kind: where its row lives, its text, where it appears, who wrote it and how it
 * is removed for everyone. Sellers are not removed here: staff open the seller's file instead.
 */
const TARGETS: Record<ContentKind, string> = {
  REVIEW: `SELECT r.id, coalesce(r.body, '') AS text, p.title_fr AS context, p.slug,
             NULL::uuid AS seller_id, r.customer_id AS author_id, r.status = 'PUBLISHED' AS visible
           FROM commerce.product_reviews r JOIN catalog.products p ON p.id = r.product_id`,
  QUESTION: `SELECT q.id, q.body AS text, p.title_fr AS context, p.slug,
               NULL::uuid AS seller_id, q.customer_id AS author_id, q.status = 'PUBLISHED' AS visible
             FROM catalog.product_questions q JOIN catalog.products p ON p.id = q.product_id`,
  ANSWER: `SELECT a.id, a.body AS text, s.name || ' · ' || p.title_fr AS context, p.slug,
             a.seller_id, a.author_user_id AS author_id, a.status = 'PUBLISHED' AS visible
           FROM catalog.product_answers a
           JOIN catalog.product_questions q ON q.id = a.question_id
           JOIN catalog.products p ON p.id = q.product_id
           JOIN sellers.sellers s ON s.id = a.seller_id`,
  SELLER: `SELECT s.id, '' AS text, s.name AS context, NULL::text AS slug, s.id AS seller_id,
             NULL::uuid AS author_id, s.status = 'APPROVED' AS visible
           FROM sellers.sellers s`,
};

type Target = {
  id: string;
  text: string;
  context: string;
  slug: string | null;
  seller_id: string | null;
  author_id: string | null;
  visible: boolean;
};

export class ModerationService {
  public constructor(private readonly pool: Pool) {}

  private async target(kind: ContentKind, id: string, client: Pool | PoolClient = this.pool) {
    const { rows } = await client.query<Target>(
      `SELECT * FROM (${TARGETS[kind]}) t WHERE t.id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }

  /** A customer reports something another person wrote, or a shop (once per item). */
  public async report(userId: string, input: ReportContentInput): Promise<void> {
    const target = await this.target(input.kind, input.targetId);
    if (target === null || !target.visible) throw new ModerationError('NOT_FOUND');
    if (target.author_id === userId) throw new ModerationError('OWN_CONTENT');
    await this.pool.query(
      `INSERT INTO platform.content_reports (kind, target_id, reporter_id, reason, details)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (kind, target_id, reporter_id) DO UPDATE
         SET reason = EXCLUDED.reason, details = EXCLUDED.details
         WHERE platform.content_reports.status = 'OPEN'`,
      [input.kind, input.targetId, userId, input.reason, input.details ?? null],
    );
  }

  /** Blocks a shop, or hides an author for this customer (the author stays anonymous). */
  public async block(userId: string, input: BlockInput): Promise<void> {
    const kind = input.kind === 'SELLER' ? 'SELLER' : 'AUTHOR';
    const source =
      input.kind === 'REVIEW_AUTHOR'
        ? 'REVIEW'
        : input.kind === 'QUESTION_AUTHOR'
          ? 'QUESTION'
          : null;
    const target = await this.target(source ?? 'SELLER', input.targetId);
    if (target === null) throw new ModerationError('NOT_FOUND');
    const blocked = kind === 'SELLER' ? target.id : target.author_id;
    if (blocked === null) throw new ModerationError('NOT_FOUND');
    if (blocked === userId) throw new ModerationError('OWN_CONTENT');
    await this.pool.query(
      `INSERT INTO identity.customer_blocks (user_id, kind, target_id, source, label)
       VALUES ($1, $2, $3, $4, left($5, 200))
       ON CONFLICT (user_id, kind, target_id) DO NOTHING`,
      [userId, kind, blocked, source, target.context],
    );
  }

  public async unblock(userId: string, blockId: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM identity.customer_blocks WHERE id = $1 AND user_id = $2',
      [blockId, userId],
    );
    return result.rowCount === 1;
  }

  /** Everything this customer chose not to see, and its own reports with their outcome. */
  public async hidden(userId: string): Promise<HiddenContent> {
    const [sellers, authors, items, reports] = await Promise.all([
      this.pool.query<{ id: string; target_id: string; name: string; created_at: Date }>(
        `SELECT b.id, b.target_id, s.name, b.created_at FROM identity.customer_blocks b
           JOIN sellers.sellers s ON s.id = b.target_id
          WHERE b.user_id = $1 AND b.kind = 'SELLER' ORDER BY b.created_at DESC LIMIT 500`,
        [userId],
      ),
      this.pool.query<{
        id: string;
        source: 'REVIEW' | 'QUESTION';
        label: string;
        created_at: Date;
      }>(
        `SELECT id, source, label, created_at FROM identity.customer_blocks
          WHERE user_id = $1 AND kind = 'AUTHOR' ORDER BY created_at DESC LIMIT 500`,
        [userId],
      ),
      // Content of hidden authors, plus whatever this customer reported (hidden at once).
      this.pool.query<{ kind: 'REVIEW' | 'QUESTION' | 'ANSWER'; id: string }>(
        `WITH authors AS (SELECT target_id FROM identity.customer_blocks
                           WHERE user_id = $1 AND kind = 'AUTHOR')
         (SELECT 'REVIEW' AS kind, r.id FROM commerce.product_reviews r
           WHERE r.customer_id IN (SELECT target_id FROM authors) AND r.status = 'PUBLISHED'
           LIMIT 4000)
         UNION ALL
         (SELECT 'QUESTION', q.id FROM catalog.product_questions q
           WHERE q.customer_id IN (SELECT target_id FROM authors) AND q.status = 'PUBLISHED'
           LIMIT 4000)
         UNION ALL
         (SELECT c.kind, c.target_id FROM platform.content_reports c
           WHERE c.reporter_id = $1 AND c.kind IN ('REVIEW', 'QUESTION', 'ANSWER')
             AND c.status <> 'KEPT'
           ORDER BY c.created_at DESC LIMIT 1000)`,
        [userId],
      ),
      this.pool.query<{
        kind: ContentKind;
        target_id: string;
        status: 'OPEN' | 'KEPT' | 'REMOVED';
        created_at: Date;
      }>(
        `SELECT kind, target_id, status, created_at FROM platform.content_reports
          WHERE reporter_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [userId],
      ),
    ]);
    const unique = (kind: string) => [
      ...new Set(items.rows.filter((row) => row.kind === kind).map((row) => row.id)),
    ];
    const labels = await Promise.all(
      reports.rows.map(async (row) => (await this.target(row.kind, row.target_id))?.context ?? '—'),
    );
    return {
      sellers: sellers.rows.map((row) => ({
        blockId: row.id,
        sellerId: row.target_id,
        name: row.name,
        createdAt: iso(row.created_at),
      })),
      authors: authors.rows.map((row) => ({
        blockId: row.id,
        source: row.source,
        label: row.label,
        createdAt: iso(row.created_at),
      })),
      hidden: {
        reviews: unique('REVIEW').slice(0, 5000),
        questions: unique('QUESTION').slice(0, 5000),
        answers: unique('ANSWER').slice(0, 5000),
      },
      reports: reports.rows.map((row, index) => ({
        kind: row.kind,
        label: labels[index] ?? '—',
        status: row.status,
        createdAt: iso(row.created_at),
      })),
    };
  }

  /** The staff queue: reports grouped by item, oldest first while open. */
  public async queue(status: 'OPEN' | 'KEPT' | 'REMOVED'): Promise<AdminContentReport[]> {
    const { rows } = await this.pool.query<{
      kind: ContentKind;
      target_id: string;
      reasons: ContentReason[];
      details: (string | null)[];
      reports: number;
      first: Date;
    }>(
      `SELECT kind, target_id, array_agg(reason ORDER BY created_at) AS reasons,
              array_agg(details ORDER BY created_at) AS details, count(*)::int AS reports,
              min(created_at) AS first
         FROM platform.content_reports WHERE status = $1
        GROUP BY kind, target_id
        ORDER BY min(created_at) ${status === 'OPEN' ? 'ASC' : 'DESC'} LIMIT 200`,
      [status],
    );
    const items: AdminContentReport[] = [];
    for (const row of rows) {
      const target = await this.target(row.kind, row.target_id);
      if (target === null) continue;
      const counts = new Map<ContentReason, number>();
      for (const reason of row.reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
      const reason = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'OTHER';
      items.push({
        kind: row.kind,
        targetId: row.target_id,
        context: target.context,
        text: target.text,
        reason,
        details: row.details.filter((d): d is string => d !== null).slice(0, 5),
        reports: row.reports,
        firstReportedAt: iso(row.first),
        status,
        authorRemovals: await this.removals(row.kind, target),
        productSlug: target.slug,
        sellerId: target.seller_id,
      });
    }
    return items;
  }

  /** How much of this author's other content staff already removed. */
  private async removals(kind: ContentKind, target: Target): Promise<number> {
    if (kind === 'SELLER' || target.author_id === null) return 0;
    if (kind === 'ANSWER') {
      const { rows } = await this.pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM catalog.product_answers
          WHERE seller_id = $1 AND status = 'HIDDEN' AND id <> $2`,
        [target.seller_id, target.id],
      );
      return rows[0]?.n ?? 0;
    }
    const { rows } = await this.pool.query<{ n: number }>(
      `SELECT (SELECT count(*) FROM commerce.product_reviews
                WHERE customer_id = $1 AND status = 'HIDDEN' AND id <> $2)
            + (SELECT count(*) FROM catalog.product_questions
                WHERE customer_id = $1 AND status = 'HIDDEN' AND id <> $2) AS n`,
      [target.author_id, target.id],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Keep the item, or remove it for everyone; closes every open report on it. */
  public async decide(staffId: string, input: DecideContentInput, correlationId: string) {
    if (input.kind === 'SELLER' && input.decision === 'REMOVE')
      throw new ModerationError('NOT_REMOVABLE');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const target = await this.target(input.kind, input.targetId, client);
      if (target === null) throw new ModerationError('NOT_FOUND');
      if (input.decision === 'REMOVE') {
        if (input.kind === 'REVIEW')
          await client.query(
            `UPDATE commerce.product_reviews SET status = 'HIDDEN',
               moderation_reason = 'Retiré après signalement', updated_at = clock_timestamp(),
               row_version = row_version + 1
             WHERE id = $1 AND status = 'PUBLISHED'`,
            [input.targetId],
          );
        if (input.kind === 'QUESTION')
          await client.query(
            `UPDATE catalog.product_questions SET status = 'HIDDEN' WHERE id = $1`,
            [input.targetId],
          );
        if (input.kind === 'ANSWER')
          await client.query(`UPDATE catalog.product_answers SET status = 'HIDDEN' WHERE id = $1`, [
            input.targetId,
          ]);
      }
      const closed = await client.query(
        `UPDATE platform.content_reports
            SET status = $3, decided_at = clock_timestamp(), decided_by = $4
          WHERE kind = $1 AND target_id = $2 AND status = 'OPEN'`,
        [input.kind, input.targetId, input.decision === 'REMOVE' ? 'REMOVED' : 'KEPT', staffId],
      );
      if (closed.rowCount === 0) throw new ModerationError('NOT_FOUND');
      await client.query(
        `INSERT INTO platform.audit_events
           (actor_type, actor_id, scope_snapshot, action, outcome, entity_type, entity_id,
            correlation_id, after_data)
         VALUES ('staff', $1, '{"type":"GLOBAL"}', $2, 'SUCCEEDED', $3, $4, $5, $6)`,
        [
          staffId,
          input.decision === 'REMOVE' ? 'content.removed' : 'content.kept',
          input.kind.toLowerCase(),
          input.targetId,
          correlationId,
          JSON.stringify({ reports: closed.rowCount }),
        ],
      );
      await client.query('COMMIT');
      return closed.rowCount ?? 0;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
