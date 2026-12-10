// The phone app's new screens (web build on 8090 or ATLAS_APP_URL, API 3003 with CORS for it;
// local demo customer and shop; places one local test order). Customer: the categories bar
// (menu button opens every category), the order's simple steps, « Écrire à la boutique » and a
// message, WhatsApp updates in the account. Shop: the order's steps and « Écrire au client »,
// the Messages inbox. Phone size, French and Arabic; axe; no sideways scroll.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const APP = process.env.ATLAS_APP_URL ?? 'http://127.0.0.1:8090';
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
const signIn = async (page, token, language, actor) => {
  await page.goto(`${APP}/`);
  await page.evaluate(
    ([lang, t, who]) => {
      localStorage.setItem('atlas.locale', lang);
      // The shop mode is stored with its actor (as in mobile-seller.mjs).
      localStorage.setItem('atlas.session', who ? JSON.stringify({ token: t, actor: who }) : t);
    },
    [language, token, actor],
  );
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

const { orderId, sellerOrderId } = await placeOrder();
const ref = sellerOrderId.slice(0, 8).toUpperCase();
const before = (await call('/api/v1/account/whatsapp', customer)).optedIn;
const browser = await chromium.launch();
try {
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true };
  await check('customer: categories bar and full list', async () => {
    const context = await browser.newContext({ ...phone, locale: 'fr-FR' });
    const page = await context.newPage();
    await signIn(page, customer, 'fr');
    await page.goto(`${APP}/`);
    const all = page.getByRole('button', { name: 'Toutes les catégories' });
    await all.waitFor({ timeout: 20000 });
    await page.waitForTimeout(500);
    await clean(page, 'home');
    await page.screenshot({ path: 'app-home.png' });
    await all.click();
    await page.getByText('Tout le catalogue').first().waitFor();
    await page.screenshot({ path: 'app-categories.png' });
    await page.getByRole('button', { name: 'Fermer' }).click();
    await context.close();
  });
  await check('customer: order steps, then a message to the shop', async () => {
    const context = await browser.newContext({ ...phone, locale: 'fr-FR' });
    const page = await context.newPage();
    await signIn(page, customer, 'fr');
    await page.goto(`${APP}/order/${orderId}`);
    await page.getByText('Envoyée').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(500);
    await clean(page, 'order');
    await page.screenshot({ path: 'app-order.png', fullPage: true });
    await page.getByRole('button', { name: 'Écrire à la boutique' }).click();
    await page.waitForURL(/\/messages\//);
    const box = page.getByLabel('Votre message');
    await box.waitFor({ timeout: 20000 });
    await box.fill('Bonjour depuis l’application');
    await page.getByRole('button', { name: 'Envoyer' }).click();
    await page.getByText('Bonjour depuis l’application').first().waitFor({ timeout: 20000 });
    await clean(page, 'thread');
    await page.screenshot({ path: 'app-thread.png' });
    await context.close();
  });
  await check('customer: WhatsApp updates in the account (Arabic)', async () => {
    const context = await browser.newContext({ ...phone, locale: 'ar' });
    const page = await context.newPage();
    await signIn(page, customer, 'ar');
    await page.goto(`${APP}/account`);
    const row = page.getByText('المتابعة عبر واتساب');
    await row.waitFor({ timeout: 20000 });
    const start = (await call('/api/v1/account/whatsapp', customer)).optedIn;
    await row.click();
    for (let i = 0; i < 40; i++) {
      if ((await call('/api/v1/account/whatsapp', customer)).optedIn !== start) break;
      await page.waitForTimeout(250);
    }
    expect((await call('/api/v1/account/whatsapp', customer)).optedIn !== start, 'not changed');
    await page.waitForTimeout(500);
    await clean(page, 'account ar');
    await page.screenshot({ path: 'app-account-ar.png', fullPage: true });
    await context.close();
  });
  await check('shop: order steps, message button and inbox', async () => {
    const context = await browser.newContext({ ...phone, locale: 'fr-FR' });
    const page = await context.newPage();
    await signIn(page, seller, 'fr', 'seller');
    await page.goto(`${APP}/seller/order/${sellerOrderId}`);
    await page.getByText('Nouvelle').first().waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Écrire au client' }).waitFor();
    await page.waitForTimeout(500);
    await clean(page, 'shop order');
    await page.screenshot({ path: 'app-shop-order.png', fullPage: true });
    await page.goto(`${APP}/messages`);
    await page.getByText(`#${ref}`).first().waitFor({ timeout: 20000 });
    await clean(page, 'shop inbox');
    await page.screenshot({ path: 'app-shop-inbox.png' });
    await context.close();
  });
} finally {
  await browser.close();
  await call('/api/v1/account/whatsapp', customer, {
    method: 'POST',
    body: JSON.stringify({ optedIn: before }),
  });
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
