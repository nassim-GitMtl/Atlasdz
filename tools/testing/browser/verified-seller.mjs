// Verified seller badge on the local stack (shop 3001, app web export 8090, API 3003, local
// database): a temporary check is recorded for a demo seller with products on sale (as staff
// would, with its current register and NIF; staff cannot verify demo sellers through the API), the shop's store page and offers and the app's store screen show the badge
// with its meaning; a check of other values (identity changed since) shows nothing. The row is
// removed at the end. The staff panel itself needs a real staff login with MFA: its API flow is
// covered by live-checkout.integration.test.ts.
//
// Run from a folder where `playwright` is installed, with the local database address:
//   node --env-file=/path/to/Amazon/.env.local verified-seller.mjs /path/to/Amazon
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.argv[2] ?? process.cwd();
const pg = createRequire(join(ROOT, 'packages/database/package.json'))('pg');
const SHOP = process.env.ATLAS_SHOP_URL ?? 'http://127.0.0.1:3001';
const SC = 'http://127.0.0.1:3002';
const APP = process.env.ATLAS_APP_URL ?? 'http://127.0.0.1:8090';
const API = 'http://127.0.0.1:3003';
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
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const host = new URL(process.env.DATABASE_URL).hostname;
if (!['127.0.0.1', 'localhost'].includes(host)) throw new Error('local database only');

// The local demo seller's shop comes first: its Seller Center account page is checked too.
const sellerToken = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;
const localSeller = (
  await (
    await fetch(`${API}/api/v1/seller/account`, {
      headers: { authorization: `Bearer ${sellerToken}` },
    })
  ).json()
).sellerId;
// A seller with a complete identity, a product on sale and no check yet (test sellers first,
// then the synthetic demo sellers).
const candidates = await db.query(
  `SELECT s.id, s.slug, s.name FROM sellers.sellers s
   WHERE s.status = 'APPROVED' AND s.closed_at IS NULL
     AND s.legal_name IS NOT NULL AND s.register_kind IS NOT NULL
     AND s.register_number IS NOT NULL AND s.tax_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM sellers.legal_verifications v WHERE v.seller_id = s.id)
     AND EXISTS (SELECT 1 FROM offers.offers o WHERE o.seller_id = s.id AND o.status = 'APPROVED')
   ORDER BY s.id = $1 DESC, s.is_synthetic, s.created_at DESC LIMIT 20`,
  [localSeller],
);
let target = null;
for (const seller of candidates.rows) {
  const products = await (
    await fetch(`${API}/api/v1/catalog/products?seller=${seller.slug}&limit=1`)
  ).json();
  if (products.items?.length) {
    target = { ...seller, product: products.items[0].slug };
    break;
  }
}
if (!target) throw new Error('no seller with a legal identity and a product on sale');
const record = (taxId) =>
  db.query(
    `INSERT INTO sellers.legal_verifications
       (seller_id, legal_name, register_kind, register_number, tax_id, verified_by)
     SELECT s.id, s.legal_name, s.register_kind, s.register_number, COALESCE($2, s.tax_id),
       (SELECT id FROM identity.users ORDER BY created_at LIMIT 1)
     FROM sellers.sellers s WHERE s.id = $1
     ON CONFLICT (seller_id) DO UPDATE SET tax_id = EXCLUDED.tax_id`,
    [target.id, taxId],
  );

const browser = await chromium.launch();
try {
  await record(null);

  await check('shop store page shows the badge and what it means', async () => {
    const page = await browser.newPage();
    await page.goto(`${SHOP}/store/${target.slug}`);
    await page.locator('.store-hero .verified-badge').getByText('Vendeur vérifié').waitFor();
    const note = await page.locator('.store-hero .verified-note').innerText();
    expect(/NIF de ce vendeur le \d/.test(note), note);
    expect(/ne garantit ni les produits ni la livraison/.test(note), note);
    await page.close();
  });

  await check('shop product page marks the verified offer', async () => {
    const page = await browser.newPage();
    await page.goto(`${SHOP}/product/${target.product}`);
    const offer = page.locator('.offer-seller', { hasText: target.name }).first();
    await offer.locator('.verified-badge').waitFor({ timeout: 10000 });
    await page.close();
  });

  await check('app store screen shows the badge and its meaning (Arabic)', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => localStorage.setItem('atlas.locale', 'ar'));
    const page = await context.newPage();
    await page.goto(`${APP}/store/${target.slug}`);
    await page.getByText('بائع موثّق').first().waitFor({ timeout: 20000 });
    await page
      .getByText(/لا يضمن المنتجات ولا التوصيل/)
      .first()
      .waitFor();
    await context.close();
  });

  await check('a check of other values (identity changed since) shows no badge', async () => {
    await record('000000000000000');
    const seller = await (await fetch(`${API}/api/v1/catalog/sellers/${target.slug}`)).json();
    expect(seller.verifiedAt === undefined, `verifiedAt ${seller.verifiedAt}`);
    const page = await browser.newPage();
    await page.goto(`${SHOP}/store/${target.slug}`);
    await page.locator('.store-hero h1').waitFor();
    expect((await page.locator('.verified-badge').count()) === 0, 'badge still shown');
    await page.close();
  });
  if (target.id === localSeller)
    await check('the seller sees on its account page that the badge is hidden', async () => {
      const page = await browser.newPage();
      await page.goto(`${SC}/local-login`);
      await page
        .locator('form:has(input[value=seller]) button[type=submit], button[value=seller]')
        .first()
        .click();
      await page.waitForURL((url) => !url.pathname.startsWith('/local-login'), {
        timeout: 15000,
      });
      await page.goto(`${SC}/account?lang=fr`);
      await page.getByText(/badge « Vendeur vérifié » est masqué/).waitFor({ timeout: 15000 });
      await record(null);
      await page.reload();
      await page.getByText(/Votre boutique affiche le badge « Vendeur vérifié »/).waitFor();
      await page.close();
    });
} finally {
  await browser.close();
  await db.query('DELETE FROM sellers.legal_verifications WHERE seller_id = $1', [target.id]);
  await db.end();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
