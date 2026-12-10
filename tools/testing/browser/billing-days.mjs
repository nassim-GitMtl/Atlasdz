// Billing restructure on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local demo seller and staff; local data only, put back at the end). The shop
// asks for Pro (waiting); staff approve it and set the shop's rates (discount, a closed place)
// from the shop's admin page; the shop sees Pro active, its three billing blocks and no closed
// place in « Mettre en avant ». Phone and computer; axe; no sideways scroll.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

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
const seller = await session('seller');
const admin = await session('admin');
const call = (token, path, body) =>
  fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then((r) => r.json());
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};
const sellerId = (await call(seller, '/api/v1/seller/account')).sellerId;
const reset = async () => {
  await call(admin, `/api/v1/admin/billing/sellers/${sellerId}`, { plan: 'FREE' });
  await call(admin, `/api/v1/admin/billing/sellers/${sellerId}/terms`, {
    discountBps: 0,
    places: [],
  });
};
await reset();

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    const shop = await browser.newContext(options);
    await shop.addCookies([
      { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await shop.newPage();
    const staff = await browser.newContext(options);
    await staff.addCookies([
      { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
      { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
    ]);
    const staffPage = await staff.newPage();
    await check(`${label}: the shop asks for Pro; it waits for Atlas DZ`, async () => {
      await page.goto(`${SC}/billing?lang=fr`, { waitUntil: 'load' });
      await page.locator('.billing-step').nth(2).waitFor({ timeout: 15000 });
      await clean(page, 'billing');
      await page.getByRole('button', { name: /Demander Pro/ }).click();
      await page.getByText('En attente de validation Atlas DZ').first().waitFor({ timeout: 15000 });
      expect((await call(seller, '/api/v1/seller/billing')).plan === 'FREE', 'Pro before approval');
    });
    await check(`${label}: staff approve and set the shop's rates`, async () => {
      await staffPage.goto(`${SC}/admin/sellers/${sellerId}?lang=fr`, { waitUntil: 'load' });
      const panel = staffPage.locator('.terms-panel');
      await panel.waitFor({ timeout: 15000 });
      await clean(staffPage, 'admin shop');
      await panel
        .locator('form:has(input[name=subscriptionId])')
        .getByRole('button', { name: 'Valider' })
        .click();
      for (let i = 0; i < 40 && (await call(seller, '/api/v1/seller/billing')).plan !== 'PRO'; i++)
        await staffPage.waitForTimeout(250);
      await staffPage.reload({ waitUntil: 'load' });
      const form = staffPage.locator('.terms-form');
      await form.locator('input[name=discount]').fill('10');
      await form.getByRole('switch', { name: 'Accueil autorisée' }).uncheck();
      await form.getByRole('button', { name: 'Enregistrer les tarifs' }).click();
      await form.getByText('Enregistré').waitFor({ timeout: 15000 });
      await staffPage.screenshot({ path: `billing-admin-${label}.png`, fullPage: true });
      const terms = await call(admin, `/api/v1/admin/billing/sellers/${sellerId}/terms`);
      expect(terms.discountBps === 1000, `discount ${terms.discountBps}`);
    });
    await check(`${label}: the shop sees Pro active and no closed place`, async () => {
      await page.goto(`${SC}/billing?lang=fr`, { waitUntil: 'load' });
      await page.getByText('actif depuis le').first().waitFor({ timeout: 15000 });
      await page.screenshot({ path: `billing-shop-${label}.png`, fullPage: true });
      await page.goto(`${SC}/promote?lang=fr`, { waitUntil: 'load' });
      await page.locator('.promote-places').waitFor({ timeout: 15000 });
      expect(
        (await page.locator('.promote-place', { hasText: /^Accueil/ }).count()) === 0,
        'home page still offered',
      );
      await clean(page, 'promote');
    });
    await shop.close();
    await staff.close();
    await reset();
  }
} finally {
  await browser.close();
  await reset();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
