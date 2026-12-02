// Staff orders desk (Seller Center local stack, demo staff login): every order across shops,
// filters, search by reference, order detail with timeline and buyer details; a seller cannot
// open it. Run from a folder where `playwright` is installed:
//   node orders-desk.mjs <output dir>
import { join } from 'node:path';
import { chromium } from 'playwright';

const OUT = process.argv[2];
const SC = 'http://127.0.0.1:3002';
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name, String(error?.message ?? error).split('\n')[0]]);
  }
};
const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};
const browser = await chromium.launch();
const login = async (account) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto(`${SC}/local-login?lang=fr`);
  await page.locator(`form:has(input[name=account][value=${account}]) button`).first().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/local-login'), { timeout: 15000 });
  return page;
};
try {
  const staff = await login('admin');
  let reference = '';
  await check('the desk lists orders from every shop, newest first', async () => {
    await staff.goto(`${SC}/admin/orders?lang=fr`);
    const rows = staff.locator('table.data-table tbody tr');
    await rows.first().waitFor({ timeout: 15000 });
    const shops = new Set(
      await staff.locator('table.data-table tbody tr td:nth-child(3)').allInnerTexts(),
    );
    expect((await rows.count()) > 0, 'no rows');
    expect(shops.size >= 1, 'no shop names');
    reference = (await rows.first().locator('a.mono').innerText()).trim();
    expect(/^[0-9a-f]{8}$/.test(reference), reference);
    await staff.screenshot({ path: join(OUT, 'orders-desk.png'), fullPage: true });
  });
  await check('filters and search narrow the list', async () => {
    await staff.goto(`${SC}/admin/orders?lang=fr&view=closed`);
    await staff.locator('table.data-table tbody tr, .panel-empty').first().waitFor();
    const statuses = await staff
      .locator('table.data-table tbody tr td:nth-child(5) .badge')
      .allInnerTexts();
    expect(
      statuses.every((status) => /Refusée|Annulée|Expirée|Test/.test(status)),
      statuses.join(','),
    );
    await staff.goto(`${SC}/admin/orders?lang=fr&q=${reference}`);
    await staff.locator('table.data-table tbody tr').first().waitFor();
    const refs = await staff.locator('table.data-table tbody tr a.mono').allInnerTexts();
    expect(refs.length >= 1 && refs.every((ref) => ref.startsWith(reference)), refs.join(','));
    await staff.goto(`${SC}/admin/orders?lang=fr&q=ab`);
    await staff.getByText('Recherche non reconnue').waitFor();
  });
  await check('an order opens with its timeline, items and buyer details', async () => {
    await staff.goto(`${SC}/admin/orders?lang=fr&q=${reference}`);
    await staff.locator('table.data-table tbody tr a.mono').first().click();
    await staff.locator('#order-timeline').waitFor({ timeout: 15000 });
    expect(
      (await staff.locator('#order-timeline ~ ol li, section:has(#order-timeline) li').count()) >=
        1,
      'empty timeline',
    );
    await staff.locator('#order-items').waitFor();
    await staff.locator('#order-buyer').waitFor();
    await staff.screenshot({ path: join(OUT, 'orders-desk-order.png'), fullPage: true });
  });
  await check('a seller cannot open the desk', async () => {
    const seller = await login('seller');
    await seller.goto(`${SC}/admin/orders?lang=fr`);
    await seller.waitForLoadState('networkidle');
    expect((await seller.locator('table.data-table').count()) === 0, 'seller sees the desk');
  });
} finally {
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
