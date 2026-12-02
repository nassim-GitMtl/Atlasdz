// Staff to-do dashboard (local stack: API 3003, Seller Center 3002, local database): an
// administrator made with the operator command signs in with an authenticator code; the
// dashboard shows what waits (with links to each queue), the menu shows the same counts, and
// the daily trends switch between 7 and 30 days, each with a table of the numbers; seller
// performance shows on the sellers list and on a seller's page.
//
// Run from a folder where `playwright` is installed:
//   node --env-file=/path/to/Amazon/.env.local admin-dashboard.mjs /path/to/Amazon <output dir>
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.argv[2];
const OUT = process.argv[3];
const SC = 'http://127.0.0.1:3002';
const pg = createRequire(join(ROOT, 'packages/database/package.json'))('pg');
if (!['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL).hostname))
  throw new Error('local database only');
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name, String(error?.message ?? error).split('\n')[0]]);
  }
};
const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

/** RFC 6238 code for a base32 secret (30 s steps, 6 digits). */
const totp = (secret, offset = 0) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/\s|=/g, '').toUpperCase())
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const at = hmac[19] & 0xf;
  return String((hmac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};

const tag = randomBytes(3).toString('hex');
const adminEmail = `tableau-${tag}@example.dz`;
const password = `Annaba-Chakhchoukha-${tag}!`;
const created = spawnSync(
  process.execPath,
  [`--env-file=${join(ROOT, '.env.local')}`, 'dist/create-staff.js', adminEmail],
  { cwd: join(ROOT, 'apps/api'), input: password, encoding: 'utf8' },
);
if (created.status !== 0) throw new Error(`create-staff: ${created.stderr || created.stdout}`);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const waiting = Number(
  (await db.query("SELECT count(*) AS n FROM offers.offers WHERE status = 'PENDING_REVIEW'"))
    .rows[0].n,
);

const browser = await chromium.launch();
const page = await (
  await browser.newContext({ viewport: { width: 1280, height: 1000 } })
).newPage();
try {
  await check('the administrator signs in with an authenticator code', async () => {
    await page.goto(`${SC}/login?lang=fr`);
    await page.fill('#login-email', adminEmail);
    await page.fill('#login-password', password);
    await page.locator('form.auth-form button[type=submit]').click();
    await page.locator('.enroll-key').waitFor({ timeout: 15000 });
    const secret = (await page.locator('.enroll-key').innerText()).replace(/\s/g, '');
    await page.fill('#login-code', totp(secret));
    await page.locator('form.auth-form button[type=submit]').click();
    await page.waitForURL(/\/moderation\/sellers/, { timeout: 15000 });
  });
  await check('the dashboard lists what waits, each linked to its queue', async () => {
    await page.goto(`${SC}/admin?lang=fr`);
    await page.locator('#admin-todo').waitFor({ timeout: 15000 });
    const cards = page.locator('.todo-grid a');
    expect((await cards.count()) === 6, `cards ${await cards.count()}`);
    const offers = page.locator('.todo-grid a', { hasText: 'Offres à valider' });
    expect(Number(await offers.locator('strong').innerText()) === waiting, 'offer count');
    expect(new URL(await offers.evaluate((a) => a.href)).pathname === '/moderation', 'offer link');
    await page.screenshot({ path: join(OUT, 'admin-dashboard.png'), fullPage: true });
  });
  await check('the menu shows the same counts', async () => {
    const link = page.locator('aside nav a[href^="/moderation?"]');
    const count = link.locator('.nav-count');
    if (waiting > 0) expect(Number(await count.innerText()) === waiting, 'menu offer count');
    else expect((await count.count()) === 0, 'count shown for nothing');
  });
  await check('trends switch between 30 and 7 days, with the numbers as a table', async () => {
    expect((await page.locator('.trend').count()) === 3, 'three charts');
    expect(
      (await page.locator('#trend-orders ~ svg, .trend:first-child tbody tr').count()) === 30,
      '30 rows',
    );
    await page.locator('.trend-range a', { hasText: '7 jours' }).click();
    await page.waitForURL(/days=7/);
    expect((await page.locator('.trend:first-child tbody tr').count()) === 7, '7 rows');
  });
  await check('seller performance shows on the sellers list and on a seller page', async () => {
    await page.goto(`${SC}/admin/sellers?lang=fr`);
    await page.locator('#performance').waitFor({ timeout: 15000 });
    const rows = page.locator('section:has(#performance) tbody tr');
    expect((await rows.count()) > 0, 'no performance rows');
    await page.screenshot({ path: join(OUT, 'admin-performance.png'), fullPage: true });
    await rows.first().locator('a').click();
    await page.waitForURL(/\/admin\/sellers\/[0-9a-f-]{36}/, { timeout: 15000 });
    await page.locator('#performance').waitFor({ timeout: 15000 });
    expect((await page.locator('section:has(#performance) tbody tr').count()) === 1, 'seller row');
  });
} finally {
  await browser.close();
  await db.end();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
