// Offers page on the local stack (Seller Center 3002, API 3003, local demo seller): tabs with
// counts, price and stock edited in the table, several offers at once, cards on a phone. Changes
// one offer's stock and price through the page, checks them in the API, then puts them back.
// ATLAS_SELLER_URL overrides the Seller Center address.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
const API = 'http://127.0.0.1:3003';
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
const call = async (path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
};
const editable = (await call('/api/v1/seller/offers')).items.filter(
  (o) => o.status === 'APPROVED' || o.status === 'PENDING_REVIEW',
);
const [a, b] = editable;
const before = await call(`/api/v1/seller/offers/${a.id}`);
const restore = async () => {
  const now = await call(`/api/v1/seller/offers/${a.id}`);
  await call(`/api/v1/seller/offers/${a.id}`, {
    priceMinor: before.priceMinor,
    availableQuantity: before.availableQuantity,
    handlingDays: now.handlingDays,
    preorder: now.preorder ?? null,
    expectedVersion: now.rowVersion,
  });
};
const browser = await chromium.launch();
try {
  for (const [label, viewport] of [
    ['computer', { width: 1366, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({ viewport, locale: 'fr-FR' });
    // Signed in as the local demo seller with an API session (works on any local port).
    await context.addCookies([
      { name: 'atlas_seller_session', value: token, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await page.goto(`${SC}/offers?lang=fr`);
    await page.locator('.offer-table').waitFor({ timeout: 15000 });
    const row = page.locator('.offer-row', { has: page.locator(`input[name="stock-${a.id}"]`) });
    const other = page.locator('.offer-row', { has: page.locator(`input[name="stock-${b.id}"]`) });

    await check(`${label}: tabs count the offers; "Stock faible" filters`, async () => {
      const all = await page.locator('.offer-tab').first().locator('strong').innerText();
      expect(Number(all) >= editable.length, `all ${all}`);
      await page.locator('.offer-tab', { hasText: 'Stock faible' }).click();
      await page.waitForURL(/view=low/);
      for (const stock of await page.locator('input[name^="stock-"]').all()) {
        const value = Number(await stock.inputValue());
        expect(value > 0 && value <= 5, `stock ${value} under "Stock faible"`);
      }
      await page.goto(`${SC}/offers?lang=fr`);
      await page.locator('.offer-table').waitFor({ timeout: 15000 });
    });

    await check(`${label}: selection puts offers out of stock; "Annuler" restores`, async () => {
      await row.locator('.pick input').check();
      await other.locator('.pick input').check();
      await page.getByText('2 offres sélectionnées').waitFor();
      await page.getByRole('button', { name: 'Mettre en rupture' }).click();
      expect((await row.locator(`input[name="stock-${a.id}"]`).inputValue()) === '0', 'a not 0');
      expect((await other.locator(`input[name="stock-${b.id}"]`).inputValue()) === '0', 'b not 0');
      await page.getByText('2 modifications non enregistrées').waitFor();
      await page.locator('.offer-savebar').getByRole('button', { name: 'Annuler' }).click();
      expect((await page.locator('.offer-savebar').count()) === 0, 'save bar still shown');
      await page.getByRole('button', { name: 'Tout désélectionner' }).click();
    });

    await check(`${label}: + on the stock, then save; the API has the new stock`, async () => {
      const now = await call(`/api/v1/seller/offers/${a.id}`);
      await row.getByRole('button', { name: /Ajouter un/ }).click();
      await page.getByText('1 modification non enregistrée').waitFor();
      await page.locator('.offer-savebar button[type=submit]').click();
      await page.getByText('Offres enregistrées : 1').waitFor({ timeout: 15000 });
      const after = await call(`/api/v1/seller/offers/${a.id}`);
      expect(
        after.availableQuantity === now.availableQuantity + 1,
        `stock ${after.availableQuantity}`,
      );
      await page.locator('.offer-savebar').waitFor({ state: 'detached', timeout: 15000 });
    });

    await check(`${label}: price +10 % on a selected offer`, async () => {
      const now = await call(`/api/v1/seller/offers/${a.id}`);
      await page.reload();
      await row.locator('.pick input').check();
      await page.getByLabel('Pourcentage').fill('10');
      await page.getByRole('button', { name: 'Changer le prix de' }).click();
      await page.locator('.offer-savebar button[type=submit]').click();
      await page.getByText('Offres enregistrées : 1').waitFor({ timeout: 15000 });
      const after = await call(`/api/v1/seller/offers/${a.id}`);
      expect(
        after.priceMinor === Math.round((now.priceMinor / 100) * 1.1) * 100,
        `price ${now.priceMinor} → ${after.priceMinor}`,
      );
    });

    await check(`${label}: no accessibility findings, no sideways scroll`, async () => {
      const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(
        scan.violations.length === 0,
        scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
      );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow <= 0, `overflow ${overflow}px`);
      await page.screenshot({ path: `/tmp/offers-${label}.png`, fullPage: true });
    });
    await restore();
  }
} finally {
  await restore().catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
