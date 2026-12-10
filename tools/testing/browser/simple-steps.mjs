// Simple order steps on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, shop 3001 or
// ATLAS_SHOP_URL, API 3003; local demo shop and customer; places one local test order). The
// shop accepts, then ships in one click without a tracking reference; the step bar follows on
// the shop's page and the customer's order page. Phone and computer; axe; no sideways scroll.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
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
const customer = await session('customer');
const call = (path, token, init = {}) =>
  fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  }).then((r) => r.json());
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};

/** One local test order from the demo shop, waiting for the shop. */
async function placeOrder() {
  const place = (await call('/api/v1/delivery/destinations', seller)).items.find(
    (d) => d.dataClass === 'synthetic',
  );
  const sellerId = (await call('/api/v1/seller/account', seller)).sellerId;
  const offer = (await call('/api/v1/catalog/products?limit=100')).items
    .flatMap((p) => p.offers)
    .find((o) => o.seller.id === sellerId && o.availableQuantity > 0);
  let cart = await call('/api/v1/cart', customer);
  for (const line of cart.items)
    cart = await call(`/api/v1/cart/items/${line.offerId}`, customer, {
      method: 'PUT',
      body: JSON.stringify({ quantity: 0, expectedVersion: cart.version }),
    });
  cart = await call(`/api/v1/cart/items/${offer.id}`, customer, {
    method: 'PUT',
    body: JSON.stringify({ quantity: 1, expectedVersion: cart.version }),
  });
  const quote = await call('/api/v1/checkout/quotes', customer, {
    method: 'POST',
    body: JSON.stringify({
      expectedCartVersion: cart.version,
      destinationId: place.id,
      deliveryContact: {
        recipientName: 'Test Étapes',
        phone: '0555667788',
        addressLine: '4 rue des Jasmins',
        city: 'Blida',
      },
    }),
  });
  const order = await call(`/api/v1/checkout/quotes/${quote.id}/place`, customer, {
    method: 'POST',
    headers: { 'idempotency-key': quote.id },
    body: '{}',
  });
  if (!order.sellerOrders)
    throw new Error(`order not placed: ${JSON.stringify(order).slice(0, 200)}`);
  return { orderId: order.id, sellerOrderId: order.sellerOrders[0].id };
}

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    const { orderId, sellerOrderId } = await placeOrder();
    const shop = await browser.newContext(options);
    await shop.addCookies([
      { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await shop.newPage();
    const current = () => page.locator('.order-steps li[aria-current=step]').first().innerText();
    await check(`${label}: accept, then ship in one click without tracking`, async () => {
      await page.goto(`${SC}/orders/${sellerOrderId}?lang=fr`, { waitUntil: 'load' });
      await page.locator('.order-steps').waitFor({ timeout: 15000 });
      expect((await current()).includes('Nouvelle'), `step ${await current()}`);
      await clean(page, 'new order');
      await page
        .locator('#order-next')
        .getByRole('button', { name: /Accepter/ })
        .click();
      await page
        .locator('.order-steps li[aria-current=step]', { hasText: 'Acceptée' })
        .waitFor({ timeout: 15000 });
      // Test orders have no default carrier (real ones show the courier or the shop).
      const carrier = page.locator('#test-carrier');
      if (!(await carrier.inputValue())) await carrier.fill('Transport test');
      expect((await page.locator('#test-tracking').inputValue()) === '', 'tracking prefilled');
      await page
        .locator('#order-next')
        .getByRole('button', { name: /expédition/i })
        .click();
      await page
        .locator('.order-steps li[aria-current=step]', { hasText: 'Expédiée' })
        .waitFor({ timeout: 15000 });
      await clean(page, 'shipped order');
      await page.screenshot({ path: `simple-steps-shop-${label}.png`, fullPage: true });
      const order = await call(`/api/v1/seller/orders/${sellerOrderId}`, seller);
      expect(order.status === 'SHIPPED', order.status);
      expect(
        order.shipment?.trackingReference === sellerOrderId.slice(0, 8).toUpperCase(),
        `tracking ${order.shipment?.trackingReference}`,
      );
    });
    await shop.close();
    await check(`${label}: the customer sees the same steps`, async () => {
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
      const own = await context.newPage();
      await own.goto(`${SHOP}/orders/${orderId}?lang=fr`, { waitUntil: 'load' });
      await own
        .locator('.order-steps li[aria-current=step]', { hasText: 'Expédiée' })
        .waitFor({ timeout: 15000 });
      await clean(own, 'customer order');
      await own.screenshot({ path: `simple-steps-customer-${label}.png`, fullPage: true });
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
