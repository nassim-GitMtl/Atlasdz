// Simple checkout (shop 3001, API 3003, local data): the shopper picks a commune once in the
// header; the header then shows it, a product page shows delivery to it without a click, and
// the cart's checkout form starts with that wilaya and commune and asks no street address.
// Signed out (cookie cart); the cart is emptied after. Synthetic data only.
import { chromium } from 'playwright';

const SHOP = 'http://127.0.0.1:3001';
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

const API = 'http://127.0.0.1:3003';
const token = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;
const api = async (path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return response.json();
};
// The local demo shop delivers to Alger Centre for this test (switched off again after).
const alger = (await api('/api/v1/delivery/destinations')).items.find(
  (d) => d.code === 'ons2021-1601',
);
const rateOf = async () =>
  (await api('/api/v1/seller/delivery')).items.find((r) => r.destination.id === alger.id);
const before = await rateOf();
await api(`/api/v1/seller/delivery/${alger.id}`, {
  expectedVersion: before?.version ?? 0,
  enabled: true,
  shippingFeeMinor: 30000,
  codCollector: 'SELLER',
});

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
let chosen = '';
try {
  await check('the header asks for a commune once, then shows it', async () => {
    await page.goto(`${SHOP}/?lang=fr`);
    const button = page.locator('.deliver-to__button');
    expect((await button.innerText()).includes('Choisir ma commune'), await button.innerText());
    await button.click();
    const panel = page.locator('#deliver-to-panel');
    const wilaya = panel.locator('select').first();
    await wilaya.locator('option').nth(1).waitFor({ state: 'attached', timeout: 15000 });
    // Only wilayas and communes with a shop delivering there are offered.
    const wilayas = await wilaya.locator('option').allInnerTexts();
    expect(wilayas.length === 2 && wilayas[1].startsWith('16'), `wilayas ${wilayas}`);
    await wilaya.selectOption({ index: 1 });
    const commune = panel.locator('select').nth(1);
    const communes = await commune.locator('option').allInnerTexts();
    expect(communes.length === 2, `communes ${communes}`);
    chosen = communes[1].trim();
    await commune.selectOption({ index: 1 });
    await page.waitForFunction(
      () =>
        !document.querySelector('#deliver-to-panel') && document.cookie.includes('atlas_commune'),
      undefined,
      { timeout: 15000 },
    );
    await page.reload();
    const label = await page.locator('.deliver-to__button').innerText();
    expect(label.includes('Livrer à'), label);
    expect(
      label.toLowerCase().includes(chosen.toLowerCase().split(' ')[0]),
      `${label} / ${chosen}`,
    );
  });
  let productPath = '';
  await check('a product page shows delivery to that commune without a click', async () => {
    // A product of the demo shop (Maison Plus).
    productPath = '/product/air-fryer-5l';
    await page.goto(`${SHOP}${productPath}?lang=fr`);
    const selects = page.locator('.delivery-estimate select');
    await selects.nth(1).waitFor({ timeout: 15000 });
    const value = await selects.nth(1).inputValue();
    expect(value !== '', 'no commune preselected on the product page');
  });
  await check('the checkout starts with that commune and asks only name and phone', async () => {
    await page.locator('form.cart-add-form button[type=submit]').first().click();
    // The "added" panel already prices the delivery to the remembered commune.
    await page.locator('.added-panel__sheet').waitFor({ timeout: 15000 });
    await page.goto(`${SHOP}/checkout?lang=fr`);
    const destination = page.locator('select[name=destinationId]');
    await destination.waitFor({ timeout: 15000 });
    const id = await destination.inputValue();
    const cookie = (await context.cookies()).find((c) => c.name === 'atlas_commune');
    expect(cookie && decodeURIComponent(cookie.value).startsWith(id) && id !== '', `form ${id}`);
    expect(
      (await page.locator('#checkout-addressLine, #checkout-city').count()) === 0,
      'address asked',
    );
    expect((await page.locator('#checkout-recipientName').count()) === 1, 'name missing');
    expect((await page.locator('#checkout-phone').count()) === 1, 'phone missing');
    expect(
      (await page.locator('#checkout-recipientName').getAttribute('autocomplete')) === 'name',
      'name autofill',
    );
    await page.screenshot({ path: '/tmp/commune-memory-checkout.png', fullPage: true });
  });
} finally {
  const current = await rateOf();
  if (current)
    await api(`/api/v1/seller/delivery/${alger.id}`, {
      expectedVersion: current.version,
      enabled: before?.enabled ?? false,
      shippingFeeMinor: before?.shippingFeeMinor ?? current.shippingFeeMinor,
      codCollector: before?.codCollector ?? current.codCollector,
    });
  // Empty the cookie cart again.
  await page.goto(`${SHOP}/cart?lang=fr`).catch(() => {});
  for (const button of await page
    .locator('form button[name=remove], form button:has-text("Retirer")')
    .all())
    await button.click().catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
