// Seller Center phone menu on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003
// or ATLAS_API_URL, local staff and seller): bottom bar with 4 entries, « Menu » lists every
// section, a section opens and the menu is closed on the new page; computers keep the side menu.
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
const cookies = (token, kind) => [
  { name: 'atlas_seller_session', value: token, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: kind, url: SC, sameSite: 'Lax' },
  ...(kind === 'staff'
    ? [{ name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' }]
    : []),
];

const browser = await chromium.launch();
try {
  for (const [who, kind, start, target] of [
    ['staff', 'staff', '/admin', 'Livraison'],
    ['seller', 'seller', '/orders', 'Livraison et paiement'],
  ]) {
    const token = await session(who === 'staff' ? 'admin' : 'seller');
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      locale: 'fr-FR',
    });
    await phone.addCookies(cookies(token, kind));
    const page = await phone.newPage();
    await check(`${who}: phone bar, full menu, a section opens`, async () => {
      await page.goto(`${SC}${start}?lang=fr`, { waitUntil: 'load' });
      const bar = page.locator('nav.mobile-tabs');
      await bar.waitFor({ timeout: 15000 });
      expect((await bar.locator('> a.mobile-tab, > details > summary').count()) === 4, '4 entries');
      expect(!(await page.locator('.sidebar nav').isVisible()), 'side menu hidden');
      await page.screenshot({ path: `mobile-menu-${who}-bar.png` });
      await bar.locator('summary').click();
      const sheet = page.locator('.mobile-menu__sheet');
      await sheet.waitFor();
      expect((await sheet.locator('.nav-link').count()) >= 8, 'all sections');
      const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(
        scan.violations.length === 0,
        scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
      );
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow <= 0, `overflow ${overflow}px`);
      await page.screenshot({ path: `mobile-menu-${who}-open.png` });
      await sheet.locator('.nav-link', { hasText: target }).first().click();
      await page.waitForURL(/delivery/, { timeout: 15000 });
      await page.locator('h1').first().waitFor();
      expect(
        !(await page.locator('.mobile-menu__sheet').isVisible()),
        'menu closed after navigating',
      );
    });
    await phone.close();
    const computer = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      locale: 'fr-FR',
    });
    await computer.addCookies(cookies(token, kind));
    const desk = await computer.newPage();
    await check(`${who}: computer keeps the side menu`, async () => {
      await desk.goto(`${SC}${start}?lang=fr`, { waitUntil: 'load' });
      await desk.locator('.sidebar nav').waitFor({ timeout: 15000 });
      expect(!(await desk.locator('nav.mobile-tabs').isVisible()), 'bar hidden');
    });
    await computer.close();
  }
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
