import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations, seedSyntheticData } from '@atlas/database';
import { seedSyntheticCatalog, SYNTHETIC_CATALOG_IDS } from '@atlas/catalog';
import { ModerationError, ModerationService } from '../../src/moderation/moderation.js';

describe('report and block with isolated PostgreSQL', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_moderation_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let service: ModerationService;
  let asker: string;
  let reader: string;
  let question: string;
  let answer: string;
  const seller = SYNTHETIC_CATALOG_IDS.sellers[0] as string;
  const staff = SYNTHETIC_CATALOG_IDS.adminUserId;

  const user = async () =>
    (
      await pool.query<{ id: string }>(
        "INSERT INTO identity.users (status, preferred_locale) VALUES ('ACTIVE', 'fr') RETURNING id",
      )
    ).rows[0]!.id;

  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(testUrl.toString());
    await seedSyntheticData(testUrl.toString(), 'test');
    pool = new Pool({ connectionString: testUrl.toString(), max: 4 });
    await seedSyntheticCatalog(pool, 'test');
    service = new ModerationService(pool);
    asker = await user();
    reader = await user();
    const product = (
      await pool.query<{ product_id: string }>(
        'SELECT product_id FROM offers.offers WHERE seller_id = $1 LIMIT 1',
        [seller],
      )
    ).rows[0]!.product_id;
    question = (
      await pool.query<{ id: string }>(
        `INSERT INTO catalog.product_questions (product_id, customer_id, body)
         VALUES ($1, $2, 'Une question de test ?') RETURNING id`,
        [product, asker],
      )
    ).rows[0]!.id;
    answer = (
      await pool.query<{ id: string }>(
        `INSERT INTO catalog.product_answers (question_id, seller_id, author_user_id, body)
         VALUES ($1, $2, $3, 'Une réponse') RETURNING id`,
        [question, seller, staff],
      )
    ).rows[0]!.id;
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });

  it('hides reported content and hidden authors for the reader only', async () => {
    await assert.rejects(
      service.report(asker, { kind: 'QUESTION', targetId: question, reason: 'OFFENSIVE' }),
      (error: unknown) => error instanceof ModerationError && error.code === 'OWN_CONTENT',
    );
    await service.report(reader, { kind: 'ANSWER', targetId: answer, reason: 'PRIVATE_INFO' });
    await service.block(reader, { kind: 'QUESTION_AUTHOR', targetId: question });
    await service.block(reader, { kind: 'SELLER', targetId: seller });
    const hidden = await service.hidden(reader);
    assert.deepEqual(hidden.hidden.answers, [answer]);
    assert.deepEqual(hidden.hidden.questions, [question]);
    assert.equal(hidden.sellers[0]?.sellerId, seller);
    // The author stays anonymous: only a label and the block's own id.
    assert.equal(hidden.authors.length, 1);
    assert.ok(!JSON.stringify(hidden).includes(asker));
    assert.equal(hidden.reports[0]?.status, 'OPEN');
    assert.equal((await service.hidden(asker)).hidden.questions.length, 0);
    assert.equal(await service.unblock(reader, hidden.authors[0]!.blockId), true);
    assert.equal(await service.unblock(asker, hidden.sellers[0]!.blockId), false);
  });

  it('lets staff remove content for everyone and closes the reports', async () => {
    await service.report(asker, { kind: 'ANSWER', targetId: answer, reason: 'OFFENSIVE' });
    const queue = await service.queue('OPEN');
    const item = queue.find((entry) => entry.targetId === answer);
    assert.equal(item?.reports, 2);
    assert.equal(item?.text, 'Une réponse');
    await assert.rejects(
      service.decide(staff, { kind: 'SELLER', targetId: seller, decision: 'REMOVE' }, randomUUID()),
    );
    assert.equal(
      await service.decide(
        staff,
        { kind: 'ANSWER', targetId: answer, decision: 'REMOVE' },
        randomUUID(),
      ),
      2,
    );
    const status = await pool.query('SELECT status FROM catalog.product_answers WHERE id = $1', [
      answer,
    ]);
    assert.equal(status.rows[0]?.status, 'HIDDEN');
    assert.equal((await service.hidden(reader)).reports[0]?.status, 'REMOVED');
    assert.equal(
      (await service.queue('OPEN')).some((entry) => entry.targetId === answer),
      false,
    );
  });
});
