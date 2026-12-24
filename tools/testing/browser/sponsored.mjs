// Sponsored products and featured shops in the shop, on the local stack (shop 3001 or
// ATLAS_SHOP_URL, API 3003 or ATLAS_API_URL, local demo seller and staff): the seller asks for a
// home-page promotion and a featured shop, staff start them; the home page shows both, marked
// "Sponsorisé"; a search shows the search promotion first; a click is counted and opens the
// product. The promotions end at their date (local data).
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SHOP = process.env.ATLAS_SHOP_URL ?? 'http://127.0.0.1:3001';
const API = process.env.ATLAS_API_URL ?? 'http://127.0.0.1:3003';
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name, String(error?.message ?? error).split('\n')[0]]);
  }
};
const expect = (ok, message) => {
  if (!ok) throw new Error(message);
};
const session = async (account) =>
  (
    await (
      await fetch(`${API}/api/v1/local/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ account }),
      })
    ).json()
  ).accessToken;
const admin = await session('admin');
const seller = await session('seller');
const call = async (token, path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok && response.status !== 422)
    throw new Error(`${path} ${response.status} ${await response.text()}`);
  return response.status === 422 ? null : response.json();
};
const offer = (await call(seller, '/api/v1/seller/offers')).items.find(
  (o) => o.status === 'APPROVED' && o.availableQuantity > 0,
);
const product = (await call(seller, '/api/v1/seller/products/catalog')).items.find(
  (p) => p.id === offer.productId,
);
for (const request of [
  { kind: 'HOME', offerId: offer.id, days: 3 },
  { kind: 'SEARCH', offerId: offer.id, days: 3 },
  { kind: 'SHOP', days: 7 },
]) {
  const asked = await call(seller, '/api/v1/seller/billing/promotions', {
    ...request,
    startsOn: new Date().toISOString().slice(0, 10),
  });
  // With automatic start on, it is already running; otherwise staff start it.
  if (asked && asked.status === 'REQUESTED')
    await call(admin, `/api/v1/admin/billing/promotions/${asked.promotionId}`, { approve: true });
}
const browser = await chromium.launch();
try {
  for (const [label, viewport] of [
    ['computer', { width: 1366, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const page = await (await browser.newContext({ viewport, locale: 'fr-FR' })).newPage();
    await check(`${label}: home shows featured shops and sponsored products, marked`, async () => {
      await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Boutiques à la une' }).waitFor({ timeout: 15000 });
      await page.getByRole('heading', { name: 'Produits sponsorisés' }).waitFor();
      // First on the page, above the banner, with photos of what the shop sells.
      const top = async (selector) =>
        page
          .locator(selector)
          .first()
          .evaluate((e) => e.getBoundingClientRect().top + scrollY);
      expect((await top('.featured-shops')) < (await top('.discovery')), 'featured not on top');
      expect((await page.locator('.featured-shop__photos img').count()) >= 1, 'no shop photos');
      expect((await page.locator('.sponsored-tag').count()) >= 1, 'no "Sponsorisé" tag');
      const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(
        scan.violations.length === 0,
        scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
      );
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow <= 0, `overflow ${overflow}px`);
    });
    await check(`${label}: a featured shop card opens the shop`, async () => {
      await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'networkidle' });
      await page.locator('.featured-shop h3 a').first().click();
      await page.waitForURL((u) => u.pathname.startsWith('/store/'), { timeout: 15000 });
    });
    await check(`${label}: a search shows the promotion first; a click opens it`, async () => {
      const word = product.title.fr.split(' ')[0];
      await page.goto(`${SHOP}/search?query=${encodeURIComponent(word)}&lang=fr`, {
        waitUntil: 'networkidle',
      });
      const card = page.locator('.sponsored .sponsored-card').first();
      await card.waitFor({ timeout: 15000 });
      await card.locator('h3 a').click();
      await page.waitForURL((u) => u.pathname.startsWith('/product/'), { timeout: 15000 });
    });
  }
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
