// Report and block (App Store guideline 1.2) on the local stack: shop 3001 or ATLAS_SHOP_URL,
// Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or ATLAS_API_URL; local demo accounts.
// A second customer (made here) asks a question, the demo seller answers; the demo customer
// reports the question, blocks the shop from its answer, sees both in Account › Blocked and
// hidden and unblocks; staff remove the question for everyone. Computer and phone, axe.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';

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
const post = async (path, body, token) => {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const get = async (path, token) =>
  (await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } })).json();
const session = async (account) =>
  (await post('/api/v1/local/session', { account })).body.accessToken;
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};

const customer = await session('customer');
const seller = await session('seller');
const admin = await session('admin');
const sellerId = (await get('/api/v1/seller/offers', seller)).items[0].sellerId;
const catalog = await get('/api/v1/catalog/products?limit=100', customer);
const product = catalog.items.find((p) => p.offers.some((o) => o.seller.id === sellerId));
expect(product, 'a product sold by the demo seller');
const sellerName = product.offers.find((o) => o.seller.id === sellerId).seller.name;

// A second customer: sign-up needs the terms accepted.
const email = `report-${randomUUID().slice(0, 8)}@example.dz`;
const password = `Test-${randomUUID()}`;
await check('sign-up is refused without the terms, accepted with them', async () => {
  expect((await post('/api/v1/auth/register/customer', { email, password })).status === 422, '422');
  const ok = await post('/api/v1/auth/register/customer', { email, password, acceptedTerms: true });
  expect(ok.status === 201, `register ${ok.status}`);
});
const other = (await post('/api/v1/auth/login', { email, password })).body.accessToken;
const run = randomUUID().slice(0, 6);
const asked = `Question de test ${run} ?`;
const answered = `Réponse du vendeur ${run}`;
await post(`/api/v1/catalog/products/${product.slug}/questions`, { body: asked }, other);
const question = (
  await get(`/api/v1/catalog/products/${product.slug}/questions`, customer)
).items.find((q) => q.body === asked);
expect(question, 'the question');
await post(`/api/v1/seller/questions/${question.id}/answer`, { body: answered }, seller);

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
  ]) {
    const context = await browser.newContext(options);
    await context.addCookies([
      {
        name: 'atlas_customer_session',
        value: customer,
        url: SHOP,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const page = await context.newPage();
    const productUrl = `${SHOP}/product/${product.slug}?lang=fr`;

    await check(`${label}: a question is reported and hidden for the customer`, async () => {
      await page.goto(productUrl, { waitUntil: 'load' });
      const item = page.locator('.product-questions li', { hasText: asked });
      if (label === 'computer') {
        await item.locator('.question-head .content-menu__button').click();
        await page.getByRole('menuitem', { name: 'Signaler cette question' }).click();
        const dialog = page.locator('dialog.moderation-dialog[open]');
        await dialog.waitFor();
        await dialog.getByLabel('Insultant, haineux ou choquant').check();
        await clean(page, 'report dialog');
        await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
        // The page refreshes: the question gives way to a note that thanks the customer.
        await page
          .getByRole('status')
          .filter({ hasText: 'vérifie sous 24 h' })
          .waitFor({ timeout: 15000 });
      }
      const note = page.locator('.product-questions li .hidden-item').last();
      await note.waitFor({ timeout: 15000 });
      await clean(page, 'hidden note');
      await note.getByRole('button', { name: 'Afficher' }).click();
      await page
        .locator('.product-questions li', { hasText: asked })
        .locator('.question')
        .waitFor();
    });

    await check(`${label}: the shop is blocked from its answer, its offers disappear`, async () => {
      await page.goto(productUrl, { waitUntil: 'load' });
      await page
        .locator('.product-questions li .hidden-item')
        .last()
        .getByRole('button', { name: 'Afficher' })
        .click();
      const answer = page.locator('.answer-row', { hasText: answered });
      await answer.locator('.content-menu__button').click();
      await page.getByRole('menuitem', { name: 'Bloquer cette boutique' }).click();
      const dialog = page.locator('dialog.moderation-dialog[open]');
      await dialog.getByRole('button', { name: 'Bloquer', exact: true }).click();
      await page.waitForTimeout(1500);
      await page.goto(productUrl, { waitUntil: 'load' });
      expect(
        (await page.locator('.offer-seller', { hasText: sellerName }).count()) === 0,
        'offer still shown',
      );
      await clean(page, 'product');
    });

    await check(`${label}: Account › Blocked and hidden lists them; unblock`, async () => {
      await page.goto(`${SHOP}/account/blocked?lang=fr`, { waitUntil: 'load' });
      await page.locator('h1', { hasText: 'Bloqués et masqués' }).waitFor();
      await page.locator('.blocked-list li', { hasText: sellerName }).waitFor();
      await page.locator('.blocked-list li', { hasText: 'Question' }).first().waitFor();
      await clean(page, 'blocked page');
      await page
        .locator('.blocked-list li', { hasText: sellerName })
        .getByRole('button', { name: 'Débloquer' })
        .click();
      await page
        .locator('.blocked-list li', { hasText: sellerName })
        .waitFor({ state: 'detached', timeout: 15000 });
    });

    await check(`${label}: the sign-up form needs the terms box`, async () => {
      const visitor = await browser.newContext(options);
      const signup = await visitor.newPage();
      await signup.goto(`${SHOP}/login?lang=fr`, { waitUntil: 'load' });
      await signup.locator('input[name=acceptedTerms]').first().waitFor({ state: 'attached' });
      await clean(signup, 'login');
      await visitor.close();
    });
    await context.close();
  }

  await check('staff remove the reported question for everyone', async () => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await context.addCookies([
      { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
      { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await page.goto(`${SC}/admin/content-reports?lang=fr`, { waitUntil: 'load' });
    const row = page.locator('tr', { hasText: asked });
    await row.waitFor({ timeout: 15000 });
    await clean(page, 'staff queue');
    await page.screenshot({ path: 'report-block-staff.png', fullPage: true });
    await row.getByRole('button', { name: 'Retirer pour tous' }).click();
    // Decided: it leaves the list of items to handle.
    await row.waitFor({ state: 'detached', timeout: 15000 });
    const left = await get(`/api/v1/catalog/products/${product.slug}/questions`, customer);
    expect(!left.items.some((q) => q.id === question.id), 'question still public');
    await context.close();
  });
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
