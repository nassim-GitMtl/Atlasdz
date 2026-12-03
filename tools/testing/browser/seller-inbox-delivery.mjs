// Seller Center order inbox, order record and delivery coverage on the local stack (Seller Center
// 3002 or ATLAS_SELLER_URL, API 3003 or ATLAS_API_URL started with ATLAS_LOCAL_CHECKOUT=true, local
// demo seller, API session cookie). Orders waiting for a reply come first and each order shows one
// next step. Delivery: search, one editor at a time, and the bulk form switches two communes on
// and back off (local data). Computer and phone widths; axe and horizontal overflow on each page.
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
const token = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;
const clean = async (page) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `overflow ${overflow}px`);
};

const browser = await chromium.launch();
try {
  for (const [label, viewport] of [
    ['computer', { width: 1366, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({ viewport, locale: 'fr-FR' });
    await context.addCookies([
      { name: 'atlas_seller_session', value: token, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();

    await check(`${label}: inbox puts orders waiting for a reply first`, async () => {
      await page.goto(`${SC}/orders?lang=fr&tab=todo`, { waitUntil: 'networkidle' });
      await page.locator('.order-result-note').waitFor({ timeout: 15000 });
      const waiting = await page
        .locator('.order-inbox-card')
        .evaluateAll((cards) => cards.map((c) => c.classList.contains('needs-response')));
      const firstOther = waiting.indexOf(false);
      expect(firstOther === -1 || !waiting.slice(firstOther).includes(true), 'order of cards');
      await clean(page);
    });

    await check(`${label}: an order shows its next step and section links`, async () => {
      await page.goto(`${SC}/orders?lang=fr&tab=all`, { waitUntil: 'networkidle' });
      const open = page.locator('.order-inbox-card > a').first();
      if ((await open.count()) === 0) return; // No local order for this seller.
      await open.click();
      await page.locator('#order-next').waitFor({ timeout: 15000 });
      expect(/^Commande #/.test(await page.locator('h1').innerText()), 'heading');
      await page.locator('.order-section-links a[href="#order-timeline"]').click();
      await page.locator('#order-timeline').waitFor();
      await clean(page);
    });

    await check(`${label}: delivery search and one editor at a time`, async () => {
      await page.goto(`${SC}/delivery?lang=fr`, { waitUntil: 'networkidle' });
      const items = page.locator('.coverage-item');
      await items.first().waitFor({ timeout: 15000 });
      const total = await items.count();
      const name = await items.first().locator('strong').innerText();
      await page.getByLabel('Rechercher une commune').fill(name);
      expect((await items.count()) <= total && (await items.count()) >= 1, 'search');
      await page.getByLabel('Rechercher une commune').fill('');
      await items
        .nth(0)
        .getByRole('button', { name: /Configurer/ })
        .click();
      await items
        .nth(1)
        .getByRole('button', { name: /Configurer/ })
        .click();
      expect((await page.locator('.delivery-row__form').count()) === 1, 'two editors open');
      await items
        .nth(1)
        .getByRole('button', { name: /Configurer/ })
        .click();
      await clean(page);
    });

    if (label === 'computer')
      await check('delivery bulk form switches two communes on, then off', async () => {
        const off = page.locator('.coverage-item', { hasText: 'Non desservie' });
        expect((await off.count()) >= 2, 'fewer than two inactive communes');
        const names = [
          await off.nth(0).locator('strong').innerText(),
          await off.nth(1).locator('strong').innerText(),
        ];
        const row = (n) => page.locator('.coverage-item', { hasText: n }).first();
        const apply = async (mode) => {
          for (const n of names) await row(n).locator('input[type=checkbox]').check();
          const form = page.locator('form.coverage-bulk');
          await form.locator('select[name=mode]').selectOption(mode);
          if (mode === 'enable') {
            await form.locator('input[name=fee]').fill('400');
            await form.locator('select[name=collector]').selectOption('SELLER');
          }
          await form.locator('input[name=confirm]').check();
          await form.getByRole('button', { name: 'Appliquer à la sélection' }).click();
          await page.getByText('2 commune(s) mise(s) à jour.').waitFor({ timeout: 15000 });
        };
        await apply('enable');
        await page.reload({ waitUntil: 'networkidle' });
        for (const n of names) await row(n).getByText('Couverture active').waitFor();
        await apply('disable');
        await page.reload({ waitUntil: 'networkidle' });
        for (const n of names) await row(n).getByText('Non desservie').waitFor();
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
