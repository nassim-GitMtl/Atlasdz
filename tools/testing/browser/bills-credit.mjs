// Bills and ad credit on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local demo seller and staff, API session cookies):
// - with ATLAS_BILL_ID (a DUE bill of the demo seller, made by the caller), the banner shows on
//   every seller page until staff record the payment;
// - staff add ad credit with an explanation on the vendor page; the seller sees it; removing
//   more than the balance is refused. The credit is put back at the end.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
const API = process.env.ATLAS_API_URL ?? 'http://127.0.0.1:3003';
const BILL = process.env.ATLAS_BILL_ID;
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
const sellerId = (await call(seller, '/api/v1/seller/offers')).items[0].sellerId;
const before = (await call(admin, `/api/v1/admin/billing/sellers/${sellerId}/credit`)).balanceMinor;
const note = `Test navigateur ${Date.now().toString(36)}`;

const browser = await chromium.launch();
const sellerSide = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'fr-FR',
});
await sellerSide.addCookies([
  { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
]);
const staff = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
await staff.addCookies([
  { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
  { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
]);
try {
  if (BILL)
    await check('an unpaid bill shows on every seller page until it is paid', async () => {
      const page = await sellerSide.newPage();
      for (const path of ['/orders', '/billing']) {
        await page.goto(`${SC}${path}?lang=fr`, { waitUntil: 'load' });
        await page.locator('.bill-banner').waitFor({ timeout: 15000 });
      }
      await clean(page, 'banner');
      await call(admin, `/api/v1/admin/billing/statements/${BILL}/paid`, { method: 'CCP' });
      await page.goto(`${SC}/orders?lang=fr`, { waitUntil: 'load' });
      await page.locator('h1').first().waitFor({ timeout: 15000 });
      expect((await page.locator('.bill-banner').count()) === 0, 'banner still shown');
      await page.close();
    });

  await check('staff add ad credit with an explanation; the seller sees it', async () => {
    const page = await staff.newPage();
    await page.goto(`${SC}/admin/sellers/${sellerId}?lang=fr`, { waitUntil: 'load' });
    const form = page.locator('form.credit-adjust');
    await form.waitFor({ timeout: 15000 });
    await form.locator('input[name=amount]').fill('10');
    await form.locator('select[name=reason]').selectOption('GOODWILL');
    await form.locator('input[name=note]').fill(note);
    await form.locator('input[name=confirm]').check();
    await form.getByRole('button', { name: 'Enregistrer l’ajustement' }).click();
    await page.locator('.credit-history', { hasText: note }).waitFor({ timeout: 15000 });
    await clean(page, 'vendor page');
    const after = (await call(admin, `/api/v1/admin/billing/sellers/${sellerId}/credit`))
      .balanceMinor;
    expect(after === before + 1000, `balance ${before} → ${after}`);
    const own = await sellerSide.newPage();
    await own.goto(`${SC}/billing?lang=fr`, { waitUntil: 'load' });
    await own.locator('.credit-history', { hasText: note }).waitFor({ timeout: 15000 });
    await clean(own, 'seller billing');
    await own.close();
    await page.close();
  });

  await check('removing more than the balance is refused', async () => {
    const page = await staff.newPage();
    await page.goto(`${SC}/admin/sellers/${sellerId}?lang=fr`, { waitUntil: 'load' });
    const form = page.locator('form.credit-adjust');
    await form.waitFor({ timeout: 15000 });
    await form.locator('input[value=REMOVE]').check();
    await form.locator('input[name=amount]').fill('99999999');
    await form.locator('input[name=note]').fill('Trop');
    await form.locator('input[name=confirm]').check();
    await form.getByRole('button', { name: 'Enregistrer l’ajustement' }).click();
    await form.locator('[role=alert]').waitFor({ timeout: 15000 });
    const now = (await call(admin, `/api/v1/admin/billing/sellers/${sellerId}/credit`))
      .balanceMinor;
    expect(now === before + 1000, 'balance changed');
    await page.close();
  });
} finally {
  await call(admin, `/api/v1/admin/billing/sellers/${sellerId}/credit`, {
    direction: 'REMOVE',
    amountMinor: 1000,
    reason: 'CORRECTION',
    note: 'Fin du test navigateur',
  }).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
