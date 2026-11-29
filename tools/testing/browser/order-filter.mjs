// Seller Center order inbox filters (3002, API 3003): tabs group statuses with counts that add
// up, and the search narrows by customer name, phone, order number or product. Read-only.
import { chromium } from 'playwright';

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
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.goto(`${SC}/local-login`);
await page
  .locator('form:has(input[value=seller]) button[type=submit], button[value=seller]')
  .first()
  .click();
await page.waitForTimeout(2000);
await check('tabs: the three groups add up to « Toutes »', async () => {
  await page.goto(`${SC}/orders?lang=fr&tab=all`);
  await page.locator('.order-filters').waitFor({ timeout: 15000 });
  const [todo, shipped, closed, all] = (
    await page.locator('.order-filters .chip-count').allInnerTexts()
  ).map(Number);
  if (todo + shipped + closed !== all) throw new Error(`${todo}+${shipped}+${closed} ≠ ${all}`);
  if ((await page.locator('.seller-order-card').count()) !== all) throw new Error('cards ≠ total');
  await page.getByRole('link', { name: /^À traiter/ }).click();
  await page.waitForURL(/tab=todo/);
  if ((await page.locator('.seller-order-card').count()) !== todo) throw new Error('todo tab');
});
await check('search narrows the list and keeps the tab', async () => {
  await page.goto(`${SC}/orders?lang=fr&tab=all`);
  const first = page.locator('.seller-order-card .mono').first();
  const number = (await first.innerText()).trim();
  await page.fill('#order-q', number);
  await page.getByRole('button', { name: 'Rechercher' }).click();
  await page.waitForURL(new RegExp(`q=${number}`));
  const cards = await page.locator('.seller-order-card').count();
  if (cards !== 1) throw new Error(`${cards} cards for order ${number}`);
  await page.fill('#order-q', 'zzzz-aucun-resultat');
  await page.getByRole('button', { name: 'Rechercher' }).click();
  await page.getByText('Aucune commande ne correspond.').waitFor({ timeout: 15000 });
});
await check('older orders load 100 at a time, without repeats, and tabs keep them', async () => {
  // Needs more than 100 past orders (the demo seller has them after a few journey runs).
  await page.goto(`${SC}/orders?lang=fr&tab=all`);
  const more = page.getByRole('link', { name: 'Afficher 100 commandes plus anciennes' });
  await more.waitFor({ timeout: 15000 });
  const shown = await page.locator('.seller-order-card').count();
  await more.click();
  await page.waitForURL(/pages=2#order-/);
  const ids = await page
    .locator('.seller-order-card .mono')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('title')));
  if (ids.length <= shown)
    throw new Error(`${ids.length} orders after loading older (${shown} before)`);
  if (new Set(ids).size !== ids.length) throw new Error('an order is listed twice');
  const closedTab = await page.getByRole('link', { name: /^Terminées/ }).getAttribute('href');
  if (!closedTab?.includes('pages=2')) throw new Error(`tab link ${closedTab}`);
});
await browser.close();
for (const r of results) console.log(r.join(' | '));
process.exitCode = results.some((r) => r[0] === 'FAIL') ? 1 : 0;
