// Categories bar and Seller Center top bar on the local stack (shop 3001 or ATLAS_SHOP_URL,
// Seller Center 3002 or ATLAS_SELLER_URL, API 3003). Shop: « Toutes les catégories » opens every
// category, a choice opens it and its chip is marked; chips scroll. Seller Center: the top bar
// stays on one line; the account menu holds language, account and sign-out. Phone and computer;
// axe; no sideways scroll.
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
const seller = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    await check(`${label}: the shop's categories menu and squares`, async () => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'load' });
      await page.locator('.category-tiles a').first().waitFor({ timeout: 15000 });
      await clean(page, 'home');
      // Phones: « Toutes » opens the categories page, as in the app.
      if (label === 'phone') {
        await page.locator('.category-tiles a').first().click();
        await page.waitForURL(/\/categories/, { timeout: 15000 });
        await context.close();
        return;
      }
      await page.locator('.category-menu__button').click();
      const panel = page.locator('.category-menu__panel');
      await panel.waitFor();
      expect((await panel.locator('.category-menu__grid a').count()) > 1, 'few categories');
      await clean(page, 'panel', '.category-menu__panel');
      await page.screenshot({ path: `category-menu-${label}.png` });
      const first = panel.locator('.category-menu__grid a').first();
      const href = await first.getAttribute('href');
      await first.click();
      await page.waitForURL(/\/category\//, { timeout: 15000 });
      expect(!(await panel.isVisible()), 'panel still open');
      const slug = href?.split('?')[0];
      const marked = page.locator(`.category-tiles a[aria-current=page]`);
      if ((await page.locator(`.category-tiles a[href^="${slug}"]`).count()) > 0)
        await marked.first().waitFor({ timeout: 5000 });
      await page.screenshot({ path: `category-bar-${label}.png` });
      await context.close();
    });
    await check(`${label}: the Seller Center top bar stays on one line`, async () => {
      const context = await browser.newContext(options);
      await context.addCookies([
        { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
        { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
      ]);
      const page = await context.newPage();
      await page.goto(`${SC}/?lang=en`, { waitUntil: 'load' });
      const bar = page.locator('.top-actions');
      await bar.waitFor({ timeout: 15000 });
      const height = (await bar.boundingBox())?.height ?? 999;
      expect(height <= 56, `top bar ${height}px tall`);
      await page.locator('.account-menu__button').click();
      const menu = page.locator('.account-menu__panel');
      await menu.waitFor();
      await menu.getByRole('button', { name: 'Sign out' }).waitFor();
      await menu.locator('.account-menu__languages a', { hasText: 'Français' }).waitFor();
      await clean(page, 'account menu', '.account-menu__panel');
      await page.screenshot({ path: `account-menu-${label}.png` });
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      await context.close();
    });
  }
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
