// Admin > Revenus > Rapports and Places on the local stack (Seller Center 3002 or ATLAS_SELLER_URL,
// API 3003 or ATLAS_API_URL, local staff, API session cookies): the monthly chart (6 or 12 bars,
// tooltip on keyboard focus, figures table), CSV export, a place limit changed and put back, and
// the six-week banner calendar. Computer and phone; axe and horizontal overflow.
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
const admin = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'admin' }),
    })
  ).json()
).accessToken;
const call = async (path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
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
const before = (await call('/api/v1/admin/billing/places')).limits;

const browser = await chromium.launch();
try {
  for (const [label, viewport] of [
    ['computer', { width: 1366, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({ viewport, locale: 'fr-FR' });
    await context.addCookies([
      { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
      { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await check(`${label}: the monthly chart, its tooltip and its table`, async () => {
      await page.goto(`${SC}/admin/revenue/reports?lang=fr`, { waitUntil: 'load' });
      await page.locator('.revenue-chart__col').first().waitFor({ timeout: 15000 });
      expect((await page.locator('.revenue-chart__col').count()) === 6, 'six bars');
      expect((await page.locator('.revenue-chart__legend li').count()) === 3, 'legend');
      await page.locator('.revenue-chart__col').last().focus();
      await page.locator('.revenue-chart__col').last().locator('.revenue-chart__tip').waitFor();
      await page.locator('.revenue-chart__table summary').click();
      expect((await page.locator('.revenue-chart__table tbody tr').count()) === 6, 'table rows');
      await clean(page, 'reports');
      await page.selectOption('select[name=months]', '12');
      await page.getByRole('button', { name: 'Afficher' }).click();
      await page.waitForURL((u) => u.searchParams.get('months') === '12', { timeout: 15000 });
      await page.locator('.revenue-chart__col').nth(11).waitFor({ timeout: 15000 });
      const csv = await page.request.get(`${SC}/admin/revenue/reports/export?months=6`);
      expect(csv.ok() && /month\W+,\W*commission_dzd/.test(await csv.text()), 'csv');
    });
    await check(`${label}: a place limit is saved; the calendar shows six weeks`, async () => {
      await page.goto(`${SC}/admin/revenue/places?lang=fr`, { waitUntil: 'load' });
      await page.locator('#limit-CART').waitFor({ timeout: 15000 });
      expect((await page.locator('.banner-calendar thead th').count()) === 7, 'six weeks');
      await clean(page, 'places');
      await page.fill('#limit-CART', String((before.CART ?? 8) + 1));
      await page.getByRole('button', { name: 'Enregistrer les limites' }).click();
      await page.locator('.place-limits').getByText('Enregistré').waitFor({ timeout: 15000 });
      const saved = (await call('/api/v1/admin/billing/places')).limits;
      expect(saved.CART === (before.CART ?? 8) + 1, `CART ${saved.CART}`);
      await call('/api/v1/admin/billing/places', { limits: before });
    });
    await context.close();
  }
} finally {
  await call('/api/v1/admin/billing/places', { limits: before }).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
