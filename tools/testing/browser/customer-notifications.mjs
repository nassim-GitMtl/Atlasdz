// Customer notifications on the local stack (shop 3001 or ATLAS_SHOP_URL, API 3003 or
// ATLAS_API_URL, local demo customer with past orders; local data only). The header bell opens
// the latest updates with photo, shop and amount; the page groups by day and filters unread;
// a click opens the order. Phone and computer; axe; no sideways scroll.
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
const customer = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'customer' }),
    })
  ).json()
).accessToken;
const clean = async (page, label, include) => {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
  const scan = await (include ? builder.include(include) : builder).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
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
    await check(`${label}: the header bell shows the latest updates`, async () => {
      await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'load' });
      const bell = page.locator('.bell-menu > summary');
      await bell.waitFor({ timeout: 15000 });
      await bell.click();
      const panel = page.locator('.bell-panel');
      await panel.waitFor();
      expect((await panel.locator('.note-row').count()) > 0, 'no lines');
      await panel.locator('.note-row__summary').first().waitFor();
      await clean(page, 'bell', '.bell-panel');
      await page.screenshot({ path: `customer-bell-${label}.png` });
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'hidden' });
    });
    await check(`${label}: the page groups by day; a click opens the order`, async () => {
      await page.goto(`${SHOP}/notifications?lang=fr`, { waitUntil: 'load' });
      await page.locator('.note-day__label').first().waitFor({ timeout: 15000 });
      await clean(page, 'page');
      await page.screenshot({ path: `customer-notifications-${label}.png`, fullPage: true });
      await page.locator('.note-segmented a', { hasText: 'Non lues' }).click();
      await page.waitForURL(/view=unread/);
      await page.goto(`${SHOP}/notifications?lang=fr`, { waitUntil: 'load' });
      await page.locator('.note-feed .note-row__main').first().click();
      await page.waitForURL(/\/orders\//, { timeout: 15000 });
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
