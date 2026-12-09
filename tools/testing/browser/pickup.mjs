// Seller Center › Livraison › Commune d'expédition on the local stack (Seller Center 3002 or
// ATLAS_SELLER_URL, API 3003 or ATLAS_API_URL, local demo seller): pick a wilaya and a commune,
// save, read it back. Computer and phone; axe and horizontal overflow.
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
const seller = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;
const pickup = async () =>
  (
    await (
      await fetch(`${API}/api/v1/seller/pickup`, { headers: { authorization: `Bearer ${seller}` } })
    ).json()
  ).communeId;

const browser = await chromium.launch();
try {
  for (const [label, viewport] of [
    ['computer', { width: 1366, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({ viewport, locale: 'fr-FR' });
    await context.addCookies([
      { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await check(`${label}: the pickup commune is chosen and saved`, async () => {
      await page.goto(`${SC}/delivery?lang=fr`, { waitUntil: 'load' });
      const card = page.locator('.pickup-card');
      await card.waitFor({ timeout: 15000 });
      await clean(page);
      const wilaya = card.locator('select').first();
      const wilayaValue = await wilaya
        .locator('option:not([disabled])')
        .nth(label === 'computer' ? 0 : 1)
        .getAttribute('value');
      await wilaya.selectOption(wilayaValue);
      const commune = card.locator('select[name=communeId]');
      const communeValue = await commune
        .locator('option:not([disabled])')
        .first()
        .getAttribute('value');
      await commune.selectOption(communeValue);
      await card.getByRole('button', { name: 'Enregistrer' }).click();
      await card.getByRole('status').waitFor({ timeout: 15000 });
      expect((await pickup()) === communeValue, 'saved commune');
      await page.screenshot({ path: `pickup-${label}.png` });
    });
    await context.close();
  }
} finally {
  await browser.close();
}
async function clean(page) {
  const scan = await new AxeBuilder({ page })
    .include('.pickup-card')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(
    scan.violations.length === 0,
    scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `overflow ${overflow}px`);
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
