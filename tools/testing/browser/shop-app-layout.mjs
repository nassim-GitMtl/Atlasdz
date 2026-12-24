// The shop on phones works like an app (local stack: shop 3001 or ATLAS_SHOP_URL, API 3003;
// local demo customer). Phone: slim top bar, no row running off screen, bottom tabs (Accueil,
// Favoris, Panier, Commandes, Compte), the Compte sheet with Messages, language…; the
// Catégories tab lists every category. Computer: the header is unchanged and no tab bar.
// Axe; no sideways scroll.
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
const customer = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'customer' }),
    })
  ).json()
).accessToken;

const browser = await chromium.launch();
try {
  await check('phone: app-like bar and tabs, Compte sheet, Catégories tab', async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      locale: 'fr-FR',
    });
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
    await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'load' });
    const tabs = page.locator('.mobile-tabs');
    await tabs.waitFor({ timeout: 15000 });
    expect(!(await page.locator('.service-nav').isVisible()), 'service row still shown');
    expect((await tabs.locator('.mobile-tab').count()) === 5, 'not 5 tabs');
    await clean(page, 'home');
    await page.screenshot({ path: 'shop-app-home.png' });
    await tabs.locator('summary.mobile-tab').click();
    const sheet = page.locator('.mobile-sheet');
    await sheet.waitFor();
    await sheet.getByRole('link', { name: 'Messages' }).waitFor();
    await sheet.getByRole('link', { name: 'العربية' }).waitFor();
    await clean(page, 'sheet', '.mobile-sheet');
    await page.screenshot({ path: 'shop-app-sheet.png' });
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    await tabs.getByRole('link', { name: 'Favoris' }).click();
    await page.waitForURL(/\/favorites/);
    expect(
      (await tabs.getByRole('link', { name: 'Favoris' }).getAttribute('aria-current')) === 'page',
      'tab not marked',
    );
    await page.goto(`${SHOP}/categories?lang=fr`, { waitUntil: 'load' });
    await page.locator('.categories-page__grid a').nth(2).waitFor({ timeout: 15000 });
    await clean(page, 'categories');
    await page.screenshot({ path: 'shop-app-categories.png', fullPage: true });
    await context.close();
  });
  await check('computer: header unchanged, no tab bar', async () => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      locale: 'fr-FR',
    });
    const page = await context.newPage();
    await page.goto(`${SHOP}/?lang=fr`, { waitUntil: 'load' });
    await page.locator('.service-nav').waitFor({ timeout: 15000 });
    expect(!(await page.locator('.mobile-tabs').isVisible()), 'tab bar on a computer');
    await clean(page, 'home');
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
