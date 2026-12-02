// Stop desk at checkout on the local stack (shop 3001, API 3003): the demo seller offers stop desk
// in one wilaya; with only that seller's product in the cart, the shop checkout offers "pickup at
// the courier office" at the seller's fee, and the summary (priced by the API) shows it. The cart
// and the seller's rate are restored at the end; no order is placed. Synthetic data only.
import { chromium } from 'playwright';

const SHOP = 'http://127.0.0.1:3001';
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
const expect = (condition, message) => {
  if (!condition) throw new Error(message);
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
const call = async (token, path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : path.startsWith('/api/v1/cart/items/') ? 'PUT' : 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.status === 204 ? null : response.json();
};
const seller = await session('seller');
const customer = await session('customer');
// The synthetic demo product (local checkout only takes test inventory), sold by the demo seller.
const offer = (await (await fetch(`${API}/api/v1/catalog/products/air-fryer-5l`)).json()).offers[0];
if (!(await call(seller, '/api/v1/seller/offers')).items.some((o) => o.id === offer.id))
  throw new Error('the demo product is not sold by the demo seller');
const destinations = (await call(customer, '/api/v1/delivery/destinations')).items;
const commune = destinations.find((d) => d.kind === 'COMMUNE' && d.wilaya);
const wilaya = commune.wilaya.id;
const rateOf = async () =>
  (await call(seller, '/api/v1/seller/delivery')).items.find((r) => r.destination.id === wilaya);
const before = await rateOf();
// A commune is offered only with its own row; this one follows the wilaya rate.
const communeRateOf = async () =>
  (await call(seller, '/api/v1/seller/delivery')).items.find(
    (r) => r.destination.id === commune.id,
  );
const communeBefore = await communeRateOf();
const cartBefore = await call(customer, '/api/v1/cart');
const setLine = async (offerId, quantity) =>
  call(customer, `/api/v1/cart/items/${offerId}`, {
    quantity,
    expectedVersion: (await call(customer, '/api/v1/cart')).version,
  });
const browser = await chromium.launch();
try {
  for (const line of cartBefore.items ?? []) await setLine(line.offerId, 0);
  await setLine(offer.id, 1);
  await call(seller, `/api/v1/seller/delivery/${wilaya}`, {
    expectedVersion: before?.version ?? 0,
    enabled: true,
    shippingFeeMinor: 60000,
    codCollector: 'SELLER',
    stopDeskFeeMinor: 35000,
  });
  await call(seller, `/api/v1/seller/delivery/${commune.id}`, {
    expectedVersion: communeBefore?.version ?? 0,
    enabled: true,
    shippingFeeMinor: 60000,
    codCollector: 'SELLER',
    useWilayaRate: true,
  });
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await page.goto(`${SHOP}/login`);
  await page.click('.auth-local form button[type=submit]');
  await page.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 });
  await check('shop checkout: the stop desk choice appears with the seller fee', async () => {
    await page.goto(`${SHOP}/checkout?lang=fr`);
    await page.selectOption('#checkout-wilaya', wilaya);
    await page.selectOption('#checkout-destination', commune.id);
    const desk = page.getByLabel(/Retrait au bureau du transporteur/);
    await desk.waitFor({ timeout: 15000 });
    expect(
      (await page.locator('fieldset.delivery-mode').innerText()).includes('350'),
      'stop desk fee not shown',
    );
    await desk.check();
  });
  await check('shop order: priced by the API at the stop desk fee, mode shown', async () => {
    for (const [field, value] of [
      ['recipientName', 'Test Stop Desk'],
      ['phone', '0555000000'],
    ])
      await page.fill(`#checkout-${field}`, value);
    // One page: the order is placed straight away (the local demo customer may order).
    await page.locator('.checkout-summary button[type=submit]').click();
    await page.waitForURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 20000 });
    await page
      .getByText(/Retrait au bureau du transporteur/)
      .first()
      .waitFor({ timeout: 15000 });
    const order = await call(
      customer,
      `/api/v1/orders/${/orders\/([0-9a-f-]{36})/.exec(page.url())[1]}`,
    );
    const sellerOrder = order.sellerOrders[0];
    expect(
      sellerOrder.snapshot.shippingFeeMinor === 35000,
      `fee ${sellerOrder.snapshot.shippingFeeMinor}`,
    );
    expect(sellerOrder.snapshot.deliveryRate?.mode === 'STOP_DESK', 'mode missing');
  });
} finally {
  // Leave the demo data as it was: the cart lines and the seller's wilaya rate.
  await browser.close();
  await setLine(offer.id, 0).catch(() => {});
  for (const line of cartBefore.items ?? [])
    await setLine(line.offerId, line.quantity).catch(() => {});
  const communeNow = await communeRateOf();
  if (communeNow)
    await call(seller, `/api/v1/seller/delivery/${commune.id}`, {
      expectedVersion: communeNow.version,
      enabled: communeBefore?.enabled ?? false,
      shippingFeeMinor: communeBefore?.shippingFeeMinor ?? 0,
      codCollector: communeBefore?.codCollector ?? 'SELLER',
      useWilayaRate: communeBefore?.useWilayaRate ?? false,
    });
  const now = await rateOf();
  await call(seller, `/api/v1/seller/delivery/${wilaya}`, {
    expectedVersion: now.version,
    enabled: before?.enabled ?? false,
    shippingFeeMinor: before?.shippingFeeMinor ?? 0,
    codCollector: before?.codCollector ?? 'SELLER',
    stopDeskFeeMinor: before?.stopDeskFeeMinor ?? null,
  });
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed || results.length !== 2 ? 1 : 0);
