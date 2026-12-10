// Notifications on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local demo seller and staff; local data only). The bell opens a panel with the
// latest lines and closes on Escape; the page filters by kind, groups by day, a click opens the
// order and marks it read; « Tout marquer comme lu » clears the count (computer run). Staff see
// what waits for them in the bell and on Admin › Notifications. Phone and computer; axe; no sideways scroll.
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
const unread = async () =>
  (
    await (
      await fetch(`${API}/api/v1/notifications?unread=1`, {
        headers: { authorization: `Bearer ${seller}` },
      })
    ).json()
  ).unreadCount;
const clean = async (page, label, include) => {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
  // An open panel covers the page: then only the panel is scanned (the page is scanned first).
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
      { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await check(`${label}: the bell opens the latest lines and closes on Escape`, async () => {
      await page.goto(`${SC}/?lang=fr`, { waitUntil: 'load' });
      await clean(page, 'home');
      await page.locator('.bell-menu > summary').click();
      const panel = page.locator('.bell-panel');
      await panel.waitFor({ timeout: 15000 });
      expect((await panel.locator('.note-row').count()) > 0, 'no lines');
      await panel.locator('.note-row__summary').first().waitFor();
      await clean(page, 'bell', '.bell-panel');
      await page.screenshot({ path: `notifications-bell-${label}.png` });
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'hidden' });
    });
    await check(`${label}: the page filters by kind and groups by day`, async () => {
      await page.goto(`${SC}/notifications?lang=fr&view=all`, { waitUntil: 'load' });
      await page.locator('.note-day__label').first().waitFor({ timeout: 15000 });
      await clean(page, 'page');
      await page.screenshot({ path: `notifications-page-${label}.png`, fullPage: true });
      await page.locator('.chips a', { hasText: 'Nouvelles' }).click();
      await page.waitForURL(/kind=NEW/);
      const rows = page.locator('.note-feed .note-row');
      await rows.first().waitFor({ timeout: 15000 });
      expect(
        (await rows.count()) === (await page.locator('.note-feed .note-row--new').count()),
        'other kinds shown',
      );
    });
    await check(`${label}: a click opens the order and marks the line read`, async () => {
      const before = await unread();
      await page.goto(`${SC}/notifications?lang=fr${before ? '' : '&view=all'}`);
      await page.locator('.note-feed .note-row__main').first().click();
      await page.waitForURL(/\/orders\//, { timeout: 15000 });
      if (before) expect((await unread()) === before - 1, `unread ${before} → ${await unread()}`);
    });
    if (label === 'computer')
      await check('computer: « Tout marquer comme lu » clears the count', async () => {
        await page.goto(`${SC}/notifications?lang=fr`, { waitUntil: 'load' });
        if (await unread())
          await page.getByRole('button', { name: 'Tout marquer comme lu' }).first().click();
        await page.getByText('Tout est à jour.').first().waitFor({ timeout: 15000 });
        expect((await unread()) === 0, 'still unread');
      });
    await context.close();
    await check(`${label}: staff see what waits for them`, async () => {
      const staff = await browser.newContext(options);
      await staff.addCookies([
        { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
        { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
        { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
      ]);
      const staffPage = await staff.newPage();
      await staffPage.goto(`${SC}/admin?lang=fr`, { waitUntil: 'load' });
      await clean(staffPage, 'staff home');
      await staffPage.locator('.bell-menu > summary').click();
      await staffPage.locator('.bell-panel').waitFor({ timeout: 15000 });
      await staffPage.getByText('À traiter').first().waitFor();
      await clean(staffPage, 'staff bell', '.bell-panel');
      await staffPage.screenshot({ path: `notifications-staff-${label}.png` });
      // The work feed page: newest first, by day; Validation keeps only approval items.
      await staffPage.locator('.bell-panel__all').click();
      await staffPage.waitForURL(/\/admin\/notifications/);
      await staffPage.locator('.note-feed').waitFor({ timeout: 15000 });
      await clean(staffPage, 'staff feed');
      await staffPage.screenshot({ path: `notifications-feed-${label}.png`, fullPage: true });
      await staffPage.locator('.chips a', { hasText: 'Validation' }).click();
      await staffPage.waitForURL(/group=APPROVAL/);
      await staffPage.locator('.note-feed').waitFor();
      await staff.close();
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
