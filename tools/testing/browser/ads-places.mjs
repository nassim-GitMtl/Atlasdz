// Advertising steps A2-A4 on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, shop 3001 or
// ATLAS_SHOP_URL, API 3003 or ATLAS_API_URL, local demo seller and staff, API session cookies):
// - a category banner written by the seller waits for staff, then shows on its category page;
// - "Produits similaires" on another product page of the same category;
// - an advertising top-up declared by the seller is credited once staff confirm it;
// - a Pro shop's banner shows on its shop page.
// Settings, plan and every promotion it starts are put back; axe and phone overflow per page.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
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
  if (!response.ok) throw new Error(`${path} ${response.status} ${await response.text()}`);
  return response.json();
};
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};

const before = (await call(admin, '/api/v1/admin/billing')).settings;
await call(admin, '/api/v1/admin/billing/settings', { ...before, autoStart: true });
const offers = (await call(seller, '/api/v1/seller/offers')).items.filter(
  (o) => o.status === 'APPROVED' && o.availableQuantity > 0,
);
const products = (await call(seller, '/api/v1/seller/products/catalog')).items;
const offer = offers[offers.length - 1];
const product = products.find((p) => p.id === offer.productId);
const sellerId = offer.sellerId;
const mine = async () =>
  (await call(seller, '/api/v1/seller/billing')).promotions.filter(
    (p) => p.offerId === offer.id && (p.kind === 'BANNER' || p.kind === 'PRODUCT'),
  );
const clear = async () => {
  for (const p of await mine()) {
    if (p.status === 'ACTIVE')
      await call(admin, `/api/v1/admin/billing/promotions/${p.promotionId}/stop`, {});
    if (p.status === 'REQUESTED' || p.status === 'SCHEDULED')
      await call(seller, `/api/v1/seller/billing/promotions/${p.promotionId}/cancel`, {}).catch(
        () => {},
      );
  }
};
await clear();

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1366, height: 900 },
  locale: 'fr-FR',
});
const shopper = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'fr-FR',
});
await context.addCookies([
  { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
]);
const staff = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
await staff.addCookies([
  { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
  { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
]);
const page = await context.newPage();
const staffPage = await staff.newPage();
const shopPage = await shopper.newPage();
const headline = `Sélection ${Date.now().toString(36)}`;
try {
  await check('a category banner waits for staff, then shows on its category page', async () => {
    await page.goto(`${SC}/promote?lang=fr`, { waitUntil: 'networkidle' });
    await page.selectOption('#promote-offer', offer.id);
    await page.locator('.promote-place', { hasText: 'Bannière de catégorie' }).click();
    await page.fill('#promote-headline', headline);
    await clean(page, 'promote');
    await page.getByRole('button', { name: 'Lancer la mise en avant' }).click();
    await page.getByText('C’est noté.').waitFor({ timeout: 15000 });
    const asked = (await mine()).find((p) => p.kind === 'BANNER' && p.status === 'REQUESTED');
    expect(asked?.headline === headline, 'banner waiting for staff, with its text');
    await call(admin, `/api/v1/admin/billing/promotions/${asked.promotionId}`, { approve: true });
    await shopPage.goto(`${SHOP}/category/${product.category.slug}?lang=fr`, {
      waitUntil: 'networkidle',
    });
    await shopPage.locator('.category-sponsor', { hasText: headline }).waitFor({ timeout: 15000 });
    await clean(shopPage, 'category');
  });

  await check('"Produits similaires" on another product page of the category', async () => {
    await call(seller, '/api/v1/seller/billing/promotions', {
      kind: 'PRODUCT',
      offerId: offer.id,
      days: 3,
      startsOn: new Date().toISOString().slice(0, 10),
    });
    const other = await shopPage
      .locator('a[href*="/product/"]')
      .evaluateAll(
        (links, own) =>
          links
            .map((a) => new URL(a.href).pathname)
            .find((path) => path.startsWith('/product/') && !path.endsWith(`/${own}`)),
        product.slug,
      );
    expect(other, 'another product in the category');
    await shopPage.goto(`${SHOP}${other}?lang=fr`, { waitUntil: 'networkidle' });
    await shopPage
      .getByRole('heading', { name: 'Produits similaires · sponsorisés' })
      .waitFor({ timeout: 15000 });
    await clean(shopPage, 'product');
  });

  await check('a top-up declared by the seller is credited once staff confirm it', async () => {
    const credit0 = (await call(seller, '/api/v1/seller/billing')).adCreditMinor;
    const reference = `TEST-${Date.now()}`;
    await page.goto(`${SC}/billing?lang=fr`, { waitUntil: 'networkidle' });
    await page.fill('input[name=amount]', '500');
    await page.selectOption('select[name=method]', 'CCP');
    await page.fill('input[name=reference]', reference);
    await page.getByRole('button', { name: 'Déclarer le versement' }).click();
    await page.getByText('C’est noté.').waitFor({ timeout: 15000 });
    await clean(page, 'billing');
    await staffPage.goto(`${SC}/admin/revenue?lang=fr`, { waitUntil: 'networkidle' });
    const row = staffPage.locator('article', { hasText: reference });
    await row.locator('input[name=confirmed]').check();
    await row.getByRole('button', { name: 'Enregistrer la décision' }).click();
    await row.waitFor({ state: 'detached', timeout: 15000 });
    const credit1 = (await call(seller, '/api/v1/seller/billing')).adCreditMinor;
    expect(credit1 - credit0 === 50_000, `credit ${credit0} → ${credit1}`);
  });

  await check('a Pro shop’s banner shows on its shop page', async () => {
    await call(admin, `/api/v1/admin/billing/sellers/${sellerId}`, { plan: 'PRO' });
    // A fresh tab: the long-lived one keeps a request open after its earlier forms.
    const pro = await context.newPage();
    await pro.goto(`${SC}/billing?lang=fr`, { waitUntil: 'load' });
    await pro.fill('#pro-banner', headline);
    await pro.getByRole('button', { name: 'Enregistrer la bannière' }).click();
    await pro.getByText('C’est noté.').first().waitFor({ timeout: 15000 });
    const slug = (await mine()).find((p) => p.sellerSlug)?.sellerSlug;
    // The shop page keeps a request open, so wait for the page itself.
    await shopPage.goto(`${SHOP}/store/${slug}?lang=fr`, { waitUntil: 'load' });
    await shopPage.locator('.category-sponsor', { hasText: headline }).waitFor({ timeout: 15000 });
    await clean(shopPage, 'store');
  });
} finally {
  await clear().catch(() => {});
  await call(admin, `/api/v1/admin/billing/sellers/${sellerId}`, { plan: 'FREE' }).catch(() => {});
  await call(admin, '/api/v1/admin/billing/settings', before).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
