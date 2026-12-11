// One account, every space (local stack: API 3003, Seller Center 3002, shop 3001, local database):
// a shop account is made administrator by the operator command (with its own password), then
// opens its own shop with the same address. The Seller Center then asks which space to open,
// the switch button moves between administration and the shop (with a new code), and the shop
// signs the same account in as a customer. Local database only.
//
// Run from a folder where `playwright` is installed:
//   node --env-file=/path/to/Amazon/.env.local one-account.mjs /path/to/Amazon <output dir>
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.argv[2];
const OUT = process.argv[3];
const API = 'http://127.0.0.1:3003/api/v1';
const SC = 'http://127.0.0.1:3002';
const SHOP = 'http://127.0.0.1:3001';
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
/** RFC 6238 code for a base32 secret, `ahead` steps after the current one. */
const totp = (secret, ahead = 0) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/\s|=/g, '').toUpperCase())
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + ahead));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const at = hmac[19] & 0xf;
  return String((hmac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};
const post = async (path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

const tag = randomBytes(3).toString('hex');
const email = `tout-${tag}@example.dz`;
const password = `Oran-Bourek-${tag}-Rouge!`;
let secret = '';
let ahead = 0;

const browser = await chromium.launch();
const page = await (
  await browser.newContext({ viewport: { width: 1280, height: 1000 } })
).newPage();
const menu = async () => {
  await page.locator('aside nav a').first().waitFor({ timeout: 15000 });
  return page
    .locator('aside nav a')
    .evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
};
/** Fills the Seller Center sign-in: password, then a space when asked, then the code. */
const signIn = async (space) => {
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.locator('form.auth-form button[type=submit]').first().click();
  if (space) {
    const choice = page.locator(`form.auth-form button[name=space][value=${space}]`);
    await Promise.race([
      choice.waitFor({ timeout: 15000 }),
      page.locator('#login-code').waitFor({ timeout: 15000 }),
    ]);
    if (await choice.isVisible()) await choice.click();
  }
  const key = page.locator('.enroll-key');
  await page.locator('#login-code').waitFor({ timeout: 15000 });
  if (await key.isVisible()) secret = (await key.innerText()).replace(/\s/g, '');
  await page.fill('#login-code', totp(secret, ahead));
  ahead += 1;
  await page.locator('form.auth-form button[type=submit]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 });
};
try {
  await check('a shop account becomes administrator with its own password', async () => {
    const shop = await post('/auth/register/customer', { email, password, acceptedTerms: true });
    expect(shop.status === 201, `register ${shop.status}`);
    const wrong = spawnSync(
      process.execPath,
      [`--env-file=${join(ROOT, '.env.local')}`, 'dist/create-staff.js', email],
      { cwd: join(ROOT, 'apps/api'), input: `Autre-${password}`, encoding: 'utf8' },
    );
    expect(wrong.status === 1 && /not its password/.test(wrong.stdout), wrong.stdout);
    const granted = spawnSync(
      process.execPath,
      [`--env-file=${join(ROOT, '.env.local')}`, 'dist/create-staff.js', email],
      { cwd: join(ROOT, 'apps/api'), input: password, encoding: 'utf8' },
    );
    expect(
      granted.status === 0 && /now also an administrator/.test(granted.stdout),
      granted.stdout,
    );
  });
  await check('the Seller Center opens administration (its only work space so far)', async () => {
    await page.goto(`${SC}/login?lang=fr`);
    await signIn();
    expect((await menu()).includes('/admin/staff'), 'not the administrator menu');
    expect(
      (await page.locator('button', { hasText: 'Passer à ma boutique' }).count()) === 0,
      'switch shown without a shop',
    );
  });
  await check('the same address opens a shop (with the account password)', async () => {
    const legal = {
      legalName: 'Tout Atlas SARL',
      registerKind: 'COMMERCE',
      registerNumber: `16/00-${parseInt(tag, 16)}B21`,
      taxId: `1${String(parseInt(tag, 16)).padStart(14, '0')}`,
      address: '1 rue Didouche Mourad, Alger',
      phone: '+213550000099',
      email: 'contact@tout.example.dz',
    };
    const shop = {
      email,
      storeName: `Tout Atlas ${tag}`,
      descriptionFr: 'Tout. — produits choisis, emballés avec soin.',
      descriptionAr: 'كل شيء. — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.',
      legal,
      locale: 'fr',
    };
    const wrong = await post('/auth/register/seller', { ...shop, password: `Autre-${password}` });
    expect(wrong.status === 409, `wrong password ${wrong.status}`);
    const opened = await post('/auth/register/seller', { ...shop, password });
    expect(opened.status === 201, `open shop ${opened.status} ${JSON.stringify(opened.body)}`);
  });
  await check('signing in again asks which space to open; the shop space opens', async () => {
    await page.locator('form.logout-form button', { hasText: 'Se déconnecter' }).click();
    await page.goto(`${SC}/login?lang=fr`);
    await page.fill('#login-email', email);
    await page.fill('#login-password', password);
    await page.locator('form.auth-form button[type=submit]').first().click();
    await page.getByText('Choisissez votre espace').waitFor({ timeout: 15000 });
    await page.screenshot({ path: join(OUT, 'one-account-choice.png') });
    await page.locator('form.auth-form button[name=space][value=seller_user]').click();
    await page.locator('#login-code').waitFor();
    await page.fill('#login-code', totp(secret, ahead));
    ahead += 1;
    await page.locator('form.auth-form button[type=submit]').click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 });
    const paths = await menu();
    expect(
      !paths.includes('/admin/staff') && !paths.some((p) => p.startsWith('/moderation')),
      `staff menu in the shop space: ${paths}`,
    );
  });
  await check('the switch button moves to administration (new code)', async () => {
    // The next code must belong to a later 30-second step than the last one used.
    await page.waitForTimeout(31000);
    ahead = 1;
    await page.locator('button', { hasText: 'Passer à l’administration' }).click();
    await page.waitForURL(/\/login\?.*space=staff/, { timeout: 15000 });
    await signIn();
    expect((await menu()).includes('/admin/staff'), 'not the administrator menu');
    await page.locator('button', { hasText: 'Passer à ma boutique' }).waitFor();
  });
  await check('the shop signs the same account in as a customer', async () => {
    const shopPage = await (await browser.newContext()).newPage();
    await shopPage.goto(`${SHOP}/login?lang=fr`);
    await shopPage.locator('form.auth-form input[name=email]').first().fill(email);
    await shopPage.locator('form.auth-form input[name=password]').first().fill(password);
    await shopPage.locator('form.auth-form button[type=submit]').first().click();
    await shopPage.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 });
    const status = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).then((response) => response.json());
    expect(
      JSON.stringify(status.spaces) === JSON.stringify(['customer', 'staff', 'seller_user']),
      JSON.stringify(status),
    );
  });
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
