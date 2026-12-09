import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Client, Pool } from 'pg';
import { runMigrations } from '@atlas/database';
import { SpeedService } from '../../src/speed/speed.js';

describe('real-user speed with isolated PostgreSQL', () => {
  const source = process.env['DATABASE_URL'];
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `atlas_speed_it_${randomBytes(8).toString('hex')}`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let created = false;
  let pool: Pool;
  let service: SpeedService;
  before(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await runMigrations(testUrl.toString());
    pool = new Pool({ connectionString: testUrl.toString(), max: 2 });
    service = new SpeedService(pool);
  });
  after(async () => {
    await pool?.end();
    if (created) await admin.query(`DROP DATABASE "${name}"`);
    await admin.end();
  });

  it('counts page views per page kind and reports the 75th percentile', async () => {
    // Four product page views on phones: three fast, one slow.
    for (const lcp of [1200, 1900, 2300, 6000])
      await service.record({
        app: 'SHOP',
        path: `/product/p-${lcp}?lang=fr`,
        device: 'PHONE',
        metrics: [
          { name: 'LCP', value: lcp },
          { name: 'CLS', value: 0.02 },
        ],
      });
    const rows = await pool.query<{ page: string; n: string }>(
      `SELECT page, sum(samples)::text AS n FROM platform.speed_daily GROUP BY page`,
    );
    // Addresses are not kept: one page kind, two metrics × four views.
    assert.deepEqual(rows.rows, [{ page: 'product', n: '8' }]);
    const report = await service.report(7);
    const lcp = report.rows.find((r) => r.metric === 'LCP');
    assert.equal(lcp?.samples, 4);
    assert.equal(lcp?.p75, 2500);
    assert.equal(lcp?.good, 3);
    assert.equal(lcp?.poor, 1);
    assert.equal(report.rows.find((r) => r.metric === 'CLS')?.good, 4);
  });
});
