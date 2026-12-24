// Product options (sizes) on the local stack (shop 3001, Seller Center 3002, API 3003, app web
// build 8090): the demo seller proposes a T-shirt in S/M/L in the Seller Center; staff see the
// sizes in the review queue and approve (API); the seller sells M and L at different prices with
// the Seller Center offer form (staff approve via API); on the shop a buyer picks L, sees L's
// price and adds it, and the cart shows "— L"; the app's product page offers the same choice.
// Local checkout only takes the synthetic catalogue, so the order side is covered by the
// commerce integration test and the staging journey. Synthetic data.
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';

const SHOP = 'http://127.0.0.1:3001';
const SC = 'http://127.0.0.1:3002';
const API = 'http://127.0.0.1:3003';
const APP = process.env.ATLAS_APP_URL ?? 'http://127.0.0.1:8090';
const tag = randomBytes(3).toString('hex');
const title = `T-shirt coton ${tag}`;

const call = async (path, token, init = {}) => {
  const response = await fetch(API + path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  if (response.status >= 400)
    throw new Error(`${init.method ?? 'GET'} ${path} → ${response.status} ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : undefined;
};
const session = async (account) =>
  (await call('/api/v1/local/session', null, { method: 'POST', body: JSON.stringify({ account }) }))
    .accessToken;
const seller = await session('seller');
const staff = await session('admin');

const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push([
      'FAIL',
      name,
      String(error?.message ?? error)
        .split('\n')[0]
        .slice(0, 300),
    ]);
  }
};
const browser = await chromium.launch();
const signedIn = async (account) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${SC}/local-login`);
  await page
    .locator(`form:has(input[value=${account}]) button[type=submit], button[value=${account}]`)
    .first()
    .click();
  await page.waitForTimeout(1500);
  return page;
};
const sc = await signedIn('seller');

let submission;
let product;
const offers = {};
await check('seller proposes a product in sizes S, M, L', async () => {
  // The guided form, step by step; a new product needs its main photo.
  await sc.goto(`${SC}/products/new?lang=fr`, { waitUntil: 'networkidle' });
  const shot = await (await browser.newContext()).newPage();
  await shot.setContent('<div style="width:400px;height:400px;background:#2f6f5e"></div>');
  const png = await shot.screenshot({ clip: { x: 0, y: 0, width: 400, height: 400 } });
  await sc
    .locator('#photo1')
    .setInputFiles({ name: 'tshirt.png', mimeType: 'image/png', buffer: png });
  await sc.getByRole('button', { name: /Continuer/ }).click();
  const category = await sc.locator('#categoryId option').nth(1).getAttribute('value');
  await sc.selectOption('#categoryId', category);
  await sc.fill('#titleFr', title);
  await sc.fill('#titleAr', `قميص قطني ${tag}`);
  await sc.getByRole('button', { name: /Continuer/ }).click();
  await sc.fill(
    '#descriptionFr',
    'Coton peigné, coupe droite. Dimensions et matière indiquées, livré emballé avec soin, idéal pour la maison.',
  );
  await sc.fill(
    '#descriptionAr',
    'قطن ممشط، قصة مستقيمة. المقاسات والمادة مذكورة، يُسلَّم مغلفًا بعناية، مثالي للبيت والهدايا.',
  );
  // Brand and model are required (owner, 2026-12-11).
  await sc.fill('#spec_brand', 'Sans marque');
  await sc.fill('#spec_model', 'Test');
  await sc.getByRole('button', { name: /Continuer/ }).click();
  await sc.selectOption('#variantKind', 'size');
  await sc.fill('#variantLabels', 'S, M, L');
  await sc.getByRole('button', { name: /Continuer/ }).click();
  await sc.getByRole('button', { name: 'Envoyer pour validation' }).click();
  await sc.waitForURL(/submitted=1/, { timeout: 15000 });
  submission = (await call('/api/v1/seller/products', seller)).items.find(
    (item) => item.title.fr === title,
  );
  if (
    JSON.stringify(submission?.variants) !==
    JSON.stringify({ kind: 'size', labels: ['S', 'M', 'L'] })
  )
    throw new Error(`submitted ${JSON.stringify(submission?.variants)}`);
});
await check('staff see the sizes in the review queue, then approve', async () => {
  const review = await signedIn('admin');
  await review.goto(`${SC}/moderation/products?lang=fr`);
  const card = review.locator('article, li, section').filter({ hasText: title }).last();
  await card.getByText('Taille :', { exact: false }).first().waitFor({ timeout: 15000 });
  for (const size of ['S', 'M', 'L'])
    await card
      .locator('.chip', { hasText: new RegExp(`^${size}$`) })
      .first()
      .waitFor();
  await review.context().close();
  const approved = await call(`/api/v1/admin/products/${submission.id}/review`, staff, {
    method: 'POST',
    body: JSON.stringify({ decision: 'APPROVED', expectedVersion: submission.rowVersion }),
  });
  product = (await call('/api/v1/seller/products/catalog', seller)).items.find(
    (item) => item.id === approved.productId,
  );
  if (product?.variants?.map((v) => v.label).join() !== 'S,M,L')
    throw new Error(`product ${JSON.stringify(product?.variants)}`);
});
await check('the offer form requires the size; one offer for M, one for L', async () => {
  for (const [size, price] of [
    ['M', '2500'],
    ['L', '2700'],
  ]) {
    await sc.goto(`${SC}/offers/new?lang=fr&productId=${product.id}`);
    const option = sc.locator('#variantId');
    await option.waitFor({ timeout: 15000 });
    await option.selectOption({ label: size });
    await sc.fill('#price', price);
    await sc.fill('#quantity', '5');
    await sc.selectOption('#handlingDays', '2');
    await sc.fill('#deliveryFee', '0');
    await sc.getByRole('button', { name: 'Envoyer pour validation' }).click();
    await sc.waitForURL(/created=1/, { timeout: 15000 });
  }
  const mine = (await call('/api/v1/seller/offers', seller)).items.filter(
    (offer) => offer.productId === product.id,
  );
  for (const offer of mine) offers[offer.variantLabel] = offer;
  if (!offers.M || !offers.L || offers.M.priceMinor !== 250000 || offers.L.priceMinor !== 270000)
    throw new Error(`offers ${JSON.stringify(mine.map((o) => [o.variantLabel, o.priceMinor]))}`);
  // Without a size, the API refuses (VARIANT_REQUIRED).
  const refused = await fetch(`${API}/api/v1/seller/offers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${seller}` },
    body: JSON.stringify({
      productId: product.id,
      priceMinor: 100000,
      availableQuantity: 1,
      handlingDays: 1,
      deliveryFeeMinor: 0,
    }),
  });
  const body = await refused.json();
  if (refused.status !== 422 || body.details?.fields?.[0]?.reason !== 'VARIANT_REQUIRED')
    throw new Error(`no size → ${refused.status} ${JSON.stringify(body.details)}`);
  for (const offer of [offers.M, offers.L])
    await call(`/api/v1/admin/offers/${offer.id}/approve`, staff, { method: 'POST', body: '{}' });
});
const shopper = await (
  await browser.newContext({ viewport: { width: 390, height: 844 } })
).newPage();
await check('shop: the buyer picks L, sees its price and adds it to the cart', async () => {
  await shopper.goto(`${SHOP}/product/${product.slug}?lang=fr`);
  const picker = shopper.locator('.variant-picker');
  await picker.waitFor({ timeout: 15000 });
  // S has no seller yet: crossed out; M (cheapest in stock) is chosen first.
  await picker.getByText('Taille', { exact: false }).first().waitFor();
  await shopper.locator('.variant-option.is-selected', { hasText: 'M' }).waitFor();
  await shopper
    .locator('.offer-price', { hasText: /2\s?500/ })
    .first()
    .waitFor();
  await shopper.locator('.variant-option', { hasText: /^L$/ }).click();
  await shopper
    .locator('.offer-price', { hasText: /2\s?700/ })
    .first()
    .waitFor({ timeout: 5000 });
  if (await shopper.locator('.offer-price', { hasText: /2\s?500/ }).count())
    throw new Error('M offer still listed under L');
  await shopper.getByRole('button', { name: 'Ajouter au panier' }).click();
  await shopper.locator('.added-panel__sheet').waitFor({ timeout: 15000 });
  await shopper.goto(`${SHOP}/cart?lang=fr`);
  await shopper.getByText(`${title} — L`).first().waitFor({ timeout: 15000 });
});
await check('app: the product page offers the same sizes', async () => {
  const app = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await app.goto(APP);
  await app.evaluate(() => localStorage.setItem('atlas.locale', 'fr'));
  await app.goto(`${APP}/product/${product.slug}`);
  const large = app.getByRole('radio', { name: 'L', exact: true }).first();
  await large.waitFor({ timeout: 20000 });
  await app.getByRole('radio', { name: 'S, épuisé', exact: true }).first().waitFor();
  await large.click();
  await app.getByText('Taille : L').waitFor();
  await app
    .getByText(/2\s?700/)
    .first()
    .waitFor();
  await app.context().close();
});

await browser.close();
for (const r of results) console.log(r.join(' | '));
process.exitCode = results.some((r) => r[0] === 'FAIL') ? 1 : 0;
