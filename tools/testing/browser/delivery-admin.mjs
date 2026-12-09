// Admin › Livraison on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local staff): the couriers page, the fee saved and put back, the price grid.
// Computer and phone; axe and horizontal overflow. No courier is contacted.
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
  if (!response.ok) throw new Error(`${path} ${response.status}`);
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
const before = (await call('/api/v1/admin/delivery/couriers')).fees;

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
    await check(`${label}: couriers page, fee saved`, async () => {
      await page.goto(`${SC}/admin/delivery?lang=fr`, { waitUntil: 'load' });
      await page.locator('h1', { hasText: 'Transporteurs' }).waitFor({ timeout: 15000 });
      await page.locator('#connect-courier').waitFor();
      await clean(page, 'couriers');
      await page.screenshot({ path: `delivery-admin-${label}.png`, fullPage: true });
      await page.fill('input[name=feeDzd]', '50');
      await page.getByRole('button', { name: 'Enregistrer les frais' }).click();
      await page.getByRole('status').filter({ hasText: 'Enregistré' }).waitFor({ timeout: 15000 });
      const saved = (await call('/api/v1/admin/delivery/couriers')).fees;
      expect(saved.feeMinor === 5000, `fee ${saved.feeMinor}`);
      await call('/api/v1/admin/delivery/fees', before);
    });
    await check(`${label}: a key the form refuses stays on the page`, async () => {
      await page.goto(`${SC}/admin/delivery?lang=fr`, { waitUntil: 'load' });
      await page.selectOption('select[name=provider]', 'ecotrack');
      await page.fill('input[name=name]', 'Test');
      await page.fill('input[name=host]', 'pas-une-adresse');
      await page.fill('input[name=token]', 'abcdefghij');
      await page.getByRole('button', { name: 'Vérifier et connecter' }).click();
      await page.getByRole('alert').first().waitFor({ timeout: 15000 });
    });
    await check(`${label}: price grid`, async () => {
      await page.goto(`${SC}/admin/delivery/prices?lang=fr&from=16&to=31`, { waitUntil: 'load' });
      await page.locator('h1', { hasText: 'Grille des prix' }).waitFor({ timeout: 15000 });
      expect((await page.locator('select[name=from] option').count()) === 58, '58 wilayas');
      await clean(page, 'grid');
    });
    await context.close();
  }
} finally {
  await call('/api/v1/admin/delivery/fees', before).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
