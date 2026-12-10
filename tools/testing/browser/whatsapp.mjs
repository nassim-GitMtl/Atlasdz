// WhatsApp choice and log on the local stack (shop 3001 or ATLAS_SHOP_URL, Seller Center 3002 or
// ATLAS_SELLER_URL, API 3003; local demo customer and staff; local data only, put back). The
// checkout offers WhatsApp updates (unchecked); staff open the WhatsApp log
// (local: nothing is sent, messages are only logged). Phone and computer; axe.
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
const customer = await session('customer');
const admin = await session('admin');
const choice = async () =>
  (
    await (
      await fetch(`${API}/api/v1/account/whatsapp`, {
        headers: { authorization: `Bearer ${customer}` },
      })
    ).json()
  ).optedIn;
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};
const before = await choice();
const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    await check(`${label}: checkout offers WhatsApp updates`, async () => {
      // The local demo customer has no password account (no account page): the checkout box
      // is checked here; the account choice is covered by the API journey test.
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
      // One demo item in the cart, so checkout opens.
      const auth = { authorization: `Bearer ${customer}`, 'content-type': 'application/json' };
      const offer = (await (await fetch(`${API}/api/v1/catalog/products?limit=100`)).json()).items
        .flatMap((p) => p.offers)
        .find((o) => o.availableQuantity > 0);
      const cart = await (await fetch(`${API}/api/v1/cart`, { headers: auth })).json();
      if (!cart.items.some((line) => line.offerId === offer.id))
        await fetch(`${API}/api/v1/cart/items/${offer.id}`, {
          method: 'PUT',
          headers: auth,
          body: JSON.stringify({ quantity: 1, expectedVersion: cart.version }),
        });
      const page = await context.newPage();
      await page.goto(`${SHOP}/checkout?lang=fr`, { waitUntil: 'load' });
      const box = page.locator('.checkout-whatsapp input[name=whatsapp]');
      await box.waitFor({ timeout: 15000 });
      expect(!(await box.isChecked()), 'checked by default');
      await page.screenshot({ path: `whatsapp-checkout-${label}.png`, fullPage: true });
      await context.close();
    });
    await check(`${label}: staff open the WhatsApp log`, async () => {
      const context = await browser.newContext(options);
      await context.addCookies([
        { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
        { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
        { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
      ]);
      const page = await context.newPage();
      await page.goto(`${SC}/admin/whatsapp?lang=fr`, { waitUntil: 'load' });
      await page.getByText('Envoi désactivé').first().waitFor({ timeout: 15000 });
      await clean(page, 'log');
      await page.screenshot({ path: `whatsapp-log-${label}.png`, fullPage: true });
      await context.close();
    });
  }
} finally {
  await browser.close();
  // Put the demo customer's choice back.
  await fetch(`${API}/api/v1/account/whatsapp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${customer}`, 'content-type': 'application/json' },
    body: JSON.stringify({ optedIn: before }),
  });
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
