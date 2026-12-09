// Speed work on the local stack (shop 3001 or ATLAS_SHOP_URL, Seller Center 3002 or
// ATLAS_SELLER_URL, API 3003 or ATLAS_API_URL, local staff, API session cookies):
// - phones get the 1080 px photo; bundled pictures are cached 30 days;
// - a page view's timings reach Admin > Vitesse (computer and phone, axe, no overflow);
// - the product page and Seller Center show a page-shaped skeleton while they load.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SHOP = process.env.ATLAS_SHOP_URL ?? 'http://127.0.0.1:3001';
const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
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
const admin = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'admin' }),
    })
  ).json()
).accessToken;
const report = async () =>
  (
    await (
      await fetch(`${API}/api/v1/admin/speed?days=1`, {
        headers: { authorization: `Bearer ${admin}` },
      })
    ).json()
  ).rows;
const productViews = async () =>
  (await report()).find((r) => r.app === 'SHOP' && r.page === 'product' && r.device === 'PHONE')
    ?.samples ?? 0;
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};
const phone = {
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2.6,
  isMobile: true,
  hasTouch: true,
  locale: 'fr-FR',
};

const browser = await chromium.launch();
try {
  const shop = await browser.newContext(phone);
  const page = await shop.newPage();
  await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'load' });
  // A product whose photo a seller uploaded (bundled demo pictures go through next/image).
  const product = await page.evaluate(
    () =>
      [...document.querySelectorAll('a[href^="/product/"]')]
        .find((a) => a.querySelector('img[src^="/media/"]'))
        ?.getAttribute('href') ?? null,
  );
  expect(product, 'a product with a seller photo on the home page');

  await check('a phone downloads the 1080 px photo of a product', async () => {
    const photos = [];
    page.on('response', (r) => r.url().includes('/media/') && photos.push(r));
    await page.goto(`${SHOP}${product}`, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const main = photos.find((r) => r.url().endsWith('-1080.webp'));
    expect(main, `no -1080 photo among ${photos.map((r) => r.url()).join(', ')}`);
    expect(main.status() === 200, `status ${main.status()}`);
    expect((await main.headerValue('content-type')) === 'image/webp', 'not WebP');
  });

  await check('bundled pictures are cached for 30 days', async () => {
    const direct = await page.request.get(`${SHOP}/assets/category-kitchen.png`);
    expect(/max-age=2592000/.test(direct.headers()['cache-control'] ?? ''), 'asset header');
    const resized = await page.request.get(
      `${SHOP}/_next/image?url=%2Fassets%2Fcategory-kitchen.png&w=640&q=75`,
    );
    expect(
      /max-age=2592000/.test(resized.headers()['cache-control'] ?? ''),
      `resized: ${resized.headers()['cache-control']}`,
    );
  });

  await check('a page view’s timings are counted when the page is left', async () => {
    const before = await productViews();
    await page.goto(`${SHOP}${product}`, { waitUntil: 'load' });
    await page.mouse.click(5, 5);
    await page.waitForTimeout(1000);
    await page.goto(`${SHOP}/cart?lang=fr`, { waitUntil: 'load' });
    for (let i = 0; i < 20 && (await productViews()) === before; i++)
      await page.waitForTimeout(250);
    // The previous check's product visit may report too, when it is left.
    expect((await productViews()) > before, `views ${before} → ${await productViews()}`);
    const refused = await page.request.post(`${SHOP}/api/vitals`, {
      headers: { origin: 'https://elsewhere.example', 'content-type': 'application/json' },
      data: { app: 'SHOP', path: '/', device: 'PHONE', metrics: [{ name: 'LCP', value: 1 }] },
    });
    expect(refused.status() === 403, `foreign origin ${refused.status()}`);
  });

  await check('the product page shows a skeleton while it loads', async () => {
    await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'load' });
    // Links are prefetched once on screen; the skeleton comes with that prefetch.
    await page.locator(`a[href="${product}"]`).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(2000);
    // Hold the product page's server answer so the skeleton stays on screen.
    await page.route('**/product/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.locator(`a[href="${product}"]`).first().click();
    await page.locator('.loading-product').waitFor({ timeout: 5000 });
    await page.screenshot({ path: 'speed-skeleton-product.png' });
    await page.unroute('**/product/**');
  });
  await shop.close();

  for (const [label, options] of [
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
    ['phone', phone],
  ]) {
    const context = await browser.newContext(options);
    await context.addCookies([
      { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
      { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
    ]);
    const staff = await context.newPage();
    await check(`${label}: Admin > Vitesse lists the shop's product page`, async () => {
      await staff.goto(`${SC}/admin/speed?lang=fr&days=1&device=PHONE`, { waitUntil: 'load' });
      await staff.locator('h1', { hasText: 'Vitesse réelle' }).waitFor({ timeout: 15000 });
      await staff
        .locator('.speed-table tbody th', { hasText: 'Produit' })
        .first()
        .waitFor({ timeout: 15000 });
      await clean(staff, 'speed');
      await staff.screenshot({ path: `speed-admin-${label}.png`, fullPage: true });
    });
    await check(`${label}: Seller Center keeps its shape while a page loads`, async () => {
      await staff.locator('a[href^="/admin/revenue"]').first().scrollIntoViewIfNeeded();
      await staff.waitForTimeout(2000);
      await staff.route('**/admin/revenue**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await route.continue();
      });
      await staff.locator('a[href^="/admin/revenue"]').first().click();
      await staff.locator('.loading-page').waitFor({ timeout: 5000 });
      await staff.screenshot({ path: `speed-skeleton-seller-${label}.png` });
      await staff.unroute('**/admin/revenue**');
    });
    await context.close();
  }
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
