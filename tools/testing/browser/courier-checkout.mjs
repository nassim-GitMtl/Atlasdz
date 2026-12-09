// Checkout with one of Atlas DZ's couriers on the local stack (shop 3001 or ATLAS_SHOP_URL, API
// 3003 or ATLAS_API_URL, local demo customer with a demo shop item in the cart). Needs a
// courier test account with a price to ATLAS_COURIER_COMMUNE (made by the caller, local data
// only). Picks the courier's office, places the order, reads the courier on the order page.
// Phone and computer; axe on the checkout.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SHOP = process.env.ATLAS_SHOP_URL ?? 'http://127.0.0.1:3001';
const API = process.env.ATLAS_API_URL ?? 'http://127.0.0.1:3003';
const COMMUNE = process.env.ATLAS_COURIER_COMMUNE;
if (!COMMUNE) throw new Error('ATLAS_COURIER_COMMUNE is required');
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
const api = (path, body, method) =>
  fetch(`${API}${path}`, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { authorization: `Bearer ${customer}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then((r) => r.json());
const fillCart = async () => {
  const products = await api('/api/v1/catalog/products?limit=100');
  const offer = products.items
    .flatMap((p) => p.offers)
    .find((o) => o.seller.id === '10000000-0000-4000-8000-000000000001' && o.availableQuantity > 0);
  const cart = await api('/api/v1/cart');
  if (!cart.items.some((line) => line.offerId === offer.id))
    await api(
      `/api/v1/cart/items/${offer.id}`,
      { quantity: 1, expectedVersion: cart.version },
      'PUT',
    );
};

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    await fillCart();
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
    await check(`${label}: the customer picks a courier office and orders`, async () => {
      await page.goto(`${SHOP}/checkout?lang=fr`, { waitUntil: 'load' });
      const wilaya = page.locator('#checkout-wilaya');
      await wilaya.waitFor({ timeout: 15000 });
      const destination = await (await fetch(`${API}/api/v1/delivery/destinations`)).json();
      const commune = destination.items.find((d) => d.id === COMMUNE);
      await wilaya.selectOption(commune.wilaya.id);
      await page.locator('#checkout-destination').selectOption(COMMUNE);
      const picker = page.locator('.courier-picker');
      await picker.waitFor({ timeout: 15000 });
      await picker.locator('.courier-option', { hasText: 'Au bureau' }).click();
      await picker.locator('.courier-desk select').waitFor({ timeout: 15000 });
      const scan = await new AxeBuilder({ page })
        .include('.courier-picker')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(scan.violations.length === 0, scan.violations.map((v) => v.id).join(', '));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow <= 0, `overflow ${overflow}px`);
      await page.screenshot({ path: `courier-checkout-${label}.png`, fullPage: true });
      // The summary names the courier, not « does not deliver ».
      await page.locator('.fee-preview li', { hasText: 'Yalidine' }).waitFor();
      expect(
        (await page.locator('.fee-preview .is-unavailable').count()) === 0,
        'unavailable shown',
      );
      await page.fill('#checkout-recipientName', 'Test Local');
      await page.fill('#checkout-phone', '0555000000');
      await page
        .getByRole('button', { name: 'Confirmer la commande' })
        .filter({ visible: true })
        .first()
        .click();
      await page.waitForURL(/\/orders\//, { timeout: 20000 });
      await page.locator('.stop-desk-mode', { hasText: 'Bureau test' }).waitFor({ timeout: 15000 });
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
