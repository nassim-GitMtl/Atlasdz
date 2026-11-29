// Seller discount codes on the local stack (shop 3001, Seller Center 3002, app web 8090, API
// 3003): the demo seller creates a code; the demo customer gets a refusal for an unknown code,
// then the discount on the shop checkout review and the order; the app review shows it too. The
// order is cancelled and the code disabled at the end. Synthetic data.
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';

const SHOP = 'http://127.0.0.1:3001';
const SC = 'http://127.0.0.1:3002';
const APP = process.env.ATLAS_APP_URL ?? 'http://127.0.0.1:8090';
const API = 'http://127.0.0.1:3003';
const SLUG = 'air-fryer-5l';
const CODE = `TEST${randomBytes(3).toString('hex').toUpperCase()}`;
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name, String(error?.message ?? error).split('\n')[0]]);
  }
};
const api = async (path, token, init = {}) => {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`${path} → ${response.status}`);
  return response.json();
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
const fillCart = async () => {
  let cart = await api('/api/v1/cart', customer);
  for (const line of cart.items)
    cart = await api(`/api/v1/cart/items/${line.offerId}`, customer, {
      method: 'PUT',
      body: JSON.stringify({ quantity: 0, expectedVersion: cart.version }),
    });
  const product = await (await fetch(`${API}/api/v1/catalog/products/${SLUG}`)).json();
  await api(`/api/v1/cart/items/${product.offers[0].id}`, customer, {
    method: 'PUT',
    body: JSON.stringify({ quantity: 1, expectedVersion: cart.version }),
  });
};
const browser = await chromium.launch();
await check('Seller Center: the seller creates a 10 % code', async () => {
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await page.goto(`${SC}/local-login`);
  await page
    .locator('form:has(input[value=seller]) button[type=submit], button[value=seller]')
    .first()
    .click();
  await page.waitForTimeout(2000);
  await page.goto(`${SC}/coupons?lang=fr`);
  await page.fill('#coupon-code', CODE.toLowerCase());
  await page.fill('#coupon-percent', '10');
  await page.getByRole('button', { name: 'Créer le code' }).click();
  await page.getByText('Code enregistré.').waitFor({ timeout: 15000 });
  await page.getByText(CODE, { exact: true }).waitFor({ timeout: 15000 });
});
let orderId = null;
await check('shop: an unknown code is refused, a valid one discounts the order', async () => {
  await fillCart();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'fr-FR',
  });
  await context.addCookies([
    { name: 'atlas_customer_session', value: customer, url: SHOP, httpOnly: true, sameSite: 'Lax' },
  ]);
  const page = await context.newPage();
  await page.goto(`${SHOP}/cart?lang=fr`);
  await page.selectOption('#checkout-wilaya', 'test');
  const value = await page
    .locator('#checkout-destination option:not([disabled])')
    .first()
    .getAttribute('value');
  await page.selectOption('#checkout-destination', value);
  await page.fill('#checkout-recipientName', 'Nadia K.');
  await page.fill('#checkout-phone', '0555112233');
  await page.fill('#checkout-addressLine', '5 rue des Frères Bouadou');
  await page.fill('#checkout-city', 'Constantine');
  await page.fill('#checkout-coupon', 'INCONNU99');
  await page.click('.order-form button[type=submit]');
  await page
    .getByText('Ce code promo ne s’applique pas à votre panier')
    .waitFor({ timeout: 20000 });
  if ((await page.inputValue('#checkout-recipientName')) !== 'Nadia K.')
    throw new Error('form lost');
  await page.fill('#checkout-coupon', CODE);
  await page.click('.order-form button[type=submit]');
  await page.waitForURL(/\/checkout\/[0-9a-f-]{36}/, { timeout: 20000 });
  await page.getByText(CODE).first().waitFor({ timeout: 15000 });
  await page.click('.order-form button[type=submit]');
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 20000 });
  orderId = /\/orders\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? null;
  await page.locator('.order-totals__discount').first().waitFor({ timeout: 15000 });
  const order = await api(`/api/v1/orders/${orderId}`, customer);
  const so = order.sellerOrders[0];
  if (so.snapshot.discount?.code !== CODE) throw new Error('discount missing on order');
  if (
    so.snapshot.totalMinor !==
    so.snapshot.itemsSubtotalMinor - so.snapshot.discount.amountMinor + so.snapshot.shippingFeeMinor
  )
    throw new Error('total mismatch');
});
await check('app: the checkout review shows the discount', async () => {
  // The order above used the only use? No cap was set, so the code applies again.
  await fillCart();
  const page = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  await page.goto(APP);
  await page.evaluate((token) => {
    localStorage.setItem('atlas.locale', 'fr');
    localStorage.setItem('atlas.session', JSON.stringify({ token, actor: 'customer' }));
  }, customer);
  await page.goto(`${APP}/checkout`);
  await page.getByLabel('Code promo (facultatif)').fill(CODE, { timeout: 20000 });
  const destination = page.getByRole('button', { name: /^Commune:/ });
  if (/Choisir/.test((await destination.getAttribute('aria-label')) ?? '')) {
    await page.getByRole('button', { name: /^Wilaya:/ }).click();
    await page.getByPlaceholder('Rechercher').last().fill('test');
    await page.getByText('Destinations de test').last().click();
    await page.getByRole('button', { name: /^Commune:/ }).click();
    await page.getByText('Destination fictive A').last().click();
  }
  for (const [label, value] of [
    ['Nom du destinataire', 'Nadia K.'],
    ['Téléphone', '0555112233'],
    ['Adresse', '5 rue des Frères Bouadou'],
    ['Ville', 'Constantine'],
  ]) {
    const field = page.getByLabel(label, { exact: true });
    if ((await field.count()) && !(await field.inputValue())) await field.fill(value);
  }
  await page.getByRole('button', { name: 'Voir le total' }).click();
  await page.waitForURL(/\/checkout\/[0-9a-f-]{36}/, { timeout: 20000 });
  await page
    .getByText(new RegExp(`Code promo ${CODE}`))
    .first()
    .waitFor({ timeout: 15000 });
});
await browser.close();
// Clean up: cancel the order, disable the code.
if (orderId) {
  const order = await api(`/api/v1/orders/${orderId}`, customer);
  for (const so of order.sellerOrders)
    await api(`/api/v1/orders/seller-orders/${so.id}/cancel`, customer, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion: so.version }),
    }).catch(() => {});
}
const coupon = (await api('/api/v1/seller/coupons', seller)).items.find((c) => c.code === CODE);
if (coupon)
  await api(`/api/v1/seller/coupons/${coupon.id}/disable`, seller, { method: 'POST', body: '{}' });
for (const r of results) console.log(r.join(' | '));
process.exitCode = results.some((r) => r[0] === 'FAIL') ? 1 : 0;
