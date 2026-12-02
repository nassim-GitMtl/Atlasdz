// Two staff levels in the Seller Center (local stack: API 3003, Seller Center 3002, local
// database): an administrator, created with the operator command, signs in with an authenticator
// code, invites a team member and gets a one-time link; the member sets a password from the link,
// signs in, sees only the approval tools and is refused the administrator's pages; the
// administrator removes the member, whose access ends at once. Local database only.
//
// Run from a folder where `playwright` is installed:
//   node --env-file=/path/to/Amazon/.env.local staff-levels.mjs /path/to/Amazon <output dir>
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
const adminEmail = `admin-${tag}@example.dz`;
const memberEmail = `moderateur-${tag}@example.dz`;
const password = `Tlemcen-Couscous-${tag}-Vert!`;
const created = spawnSync(
  process.execPath,
  [`--env-file=${join(ROOT, '.env.local')}`, 'dist/create-staff.js', adminEmail],
  { cwd: join(ROOT, 'apps/api'), input: password, encoding: 'utf8' },
);
if (created.status !== 0) throw new Error(`create-staff: ${created.stderr || created.stdout}`);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const sellerId = (
  await db.query("SELECT id FROM sellers.sellers WHERE status = 'APPROVED' LIMIT 1")
).rows[0]?.id;

/** Signs in through the login form, enrolling the authenticator app on first sign-in. */
const signIn = async (page, email) => {
  await page.goto(`${SC}/login?lang=fr`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.locator('form.auth-form button[type=submit]').click();
  await page.locator('.enroll-key').waitFor({ timeout: 15000 });
  const secret = (await page.locator('.enroll-key').innerText()).replace(/\s/g, '');
  await page.fill('#login-code', totp(secret));
  await page.locator('form.auth-form button[type=submit]').click();
  await page.waitForURL(/\/moderation\/sellers/, { timeout: 15000 });
};
const menu = async (page) => {
  // The address changes before the page has streamed in: wait for the menu itself.
  await page.locator('aside nav a').first().waitFor({ timeout: 15000 });
  return page
    .locator('aside nav a')
    .evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
};

const browser = await chromium.launch();
const adminPage = await (
  await browser.newContext({ viewport: { width: 1280, height: 1000 } })
).newPage();
const memberPage = await (
  await browser.newContext({ viewport: { width: 1280, height: 1000 } })
).newPage();
let link = '';
try {
  await check('the administrator signs in and sees the team page in the menu', async () => {
    await signIn(adminPage, adminEmail);
    const paths = await menu(adminPage);
    for (const path of ['/admin/staff', '/admin/customers', '/admin/audit'])
      expect(paths.includes(path), `${path} missing from ${paths}`);
  });
  await check('the administrator invites a member and gets a one-time link', async () => {
    await adminPage.goto(`${SC}/admin/staff?lang=fr`);
    await adminPage.getByText(adminEmail).waitFor();
    await adminPage.fill('#staff-email', memberEmail);
    await adminPage.locator('form:has(#staff-email) button.button').last().click();
    const field = adminPage.locator('input[readonly]');
    await field.waitFor({ timeout: 15000 });
    link = await field.inputValue();
    expect(/\/reset-password\?token=[A-Za-z0-9_-]{43}&lang=fr&welcome=1$/.test(link), link);
    await adminPage.screenshot({ path: join(OUT, 'staff-invite.png'), fullPage: true });
  });
  await check('the member sets a password from the link and signs in', async () => {
    await memberPage.goto(link);
    await memberPage.getByText('Bienvenue dans l’équipe').waitFor();
    await memberPage.fill('#reset-password', password);
    await memberPage.locator('form:has(#reset-password) button[type=submit]').click();
    await memberPage.waitForTimeout(1500);
    await signIn(memberPage, memberEmail);
  });
  await check('the member sees only the approval tools', async () => {
    const paths = await menu(memberPage);
    for (const path of ['/admin/staff', '/admin/customers', '/admin/audit'])
      expect(!paths.includes(path), `${path} shown to a member`);
    expect(paths.includes('/admin/sellers'), `sellers missing from ${paths}`);
    await memberPage.goto(`${SC}/admin/staff?lang=fr`);
    await memberPage.getByText('Cette page est réservée à l’administrateur.').waitFor();
    await memberPage.goto(`${SC}/admin?lang=fr`);
    await memberPage.locator('#admin-metrics').waitFor();
    expect(
      (await memberPage.locator('aside nav a[href^="/admin/categories"]').count()) === 0,
      'categories shown',
    );
    await memberPage.goto(`${SC}/admin/sellers/${sellerId}?lang=fr`);
    await memberPage.locator('#verification').waitFor();
    expect((await memberPage.locator('#danger').count()) === 0, 'close-account zone shown');
    await memberPage.screenshot({ path: join(OUT, 'staff-member-seller.png'), fullPage: true });
  });
  await check('the administrator removes the member, whose access ends', async () => {
    await adminPage.goto(`${SC}/admin/staff?lang=fr`);
    const row = adminPage.locator('tr', { hasText: memberEmail });
    await row.getByText('Actif').waitFor();
    await row.locator('button.danger').click();
    // The member leaves the list (the page reloads without them).
    await adminPage.locator('tr', { hasText: memberEmail }).waitFor({ state: 'detached' });
    await memberPage.goto(`${SC}/moderation/sellers?lang=fr`);
    await memberPage.waitForLoadState('networkidle');
    const signedOut =
      memberPage.url().includes('/login') ||
      /expiré|Reconnectez-vous/.test(await memberPage.locator('body').innerText());
    expect(signedOut, `member still in: ${memberPage.url()}`);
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
