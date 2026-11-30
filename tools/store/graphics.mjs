// Play Store graphics from the local stack (app web export on 8090, API 3003): the 1024×500
// feature graphic, and phone screenshots (1080×1920) in French and Arabic. Drafts: the final
// screenshots should come from the Android build on a real phone. Uses the synthetic demo data;
// a cart line it adds for the checkout screen is removed at the end.
//
// Run from a folder where `playwright` is installed:
//   node /path/to/Amazon/tools/store/graphics.mjs /path/to/Amazon
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.argv[2] ?? process.cwd();
const OUT = join(ROOT, 'docs/store/graphics');
const APP = process.env.ATLAS_APP_URL ?? 'http://127.0.0.1:8090';
const API = 'http://127.0.0.1:3003';
const SLUG = 'air-fryer-5l';
mkdirSync(join(OUT, 'fr'), { recursive: true });
mkdirSync(join(OUT, 'ar'), { recursive: true });

const call = async (path, token, body, method) => {
  const response = await fetch(`${API}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${path} → ${response.status}`);
  return response.json();
};
const session = async (account) =>
  (await call('/api/v1/local/session', null, { account })).accessToken;

const browser = await chromium.launch();

// Feature graphic: the app icon, name and what the app does (no claims beyond the listing).
const icon = readFileSync(join(ROOT, 'mobile/assets/icon.png')).toString('base64');
const feature = await (
  await browser.newContext({ viewport: { width: 1024, height: 500 } })
).newPage();
await feature.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:1024px;height:500px;display:flex;align-items:center;gap:56px;
    padding:0 80px;box-sizing:border-box;background:#2957f5;color:#fff;
    font-family:-apple-system,'Segoe UI',Roboto,sans-serif}
  img{width:220px;height:220px;border-radius:48px;background:#fff}
  h1{margin:0 0 18px;font-size:76px;letter-spacing:-2px}
  p{margin:0;font-size:30px;line-height:1.35;opacity:.95}
  .ar{margin-top:14px;font-size:28px;direction:rtl;text-align:left}
</style></head><body><img src="data:image/png;base64,${icon}" alt="">
  <div><h1>atlas dz</h1><p>Vendeurs algériens · Paiement à la livraison<br>Livraison dans votre commune</p>
  <p class="ar">اشترِ من بائعين جزائريين وادفع عند الاستلام</p></div></body></html>`);
await feature.screenshot({ path: join(OUT, 'feature-graphic-1024x500.png') });

// Phone screenshots: 360×640 at 3× = 1080×1920 (9:16, within Play's limits).
const customer = await session('customer');
const seller = await session('seller');
const product = await call(`/api/v1/catalog/products/${SLUG}`);
const offerId = product.offers[0].id;
const cartBefore = await call('/api/v1/cart', customer);
const added = !cartBefore.items?.some((item) => item.offerId === offerId);
if (added)
  await call(
    `/api/v1/cart/items/${offerId}`,
    customer,
    { quantity: 1, expectedVersion: cartBefore.version },
    'PUT',
  );
const orders = await call('/api/v1/orders', customer);
const delivered = orders.items.find((order) =>
  order.sellerOrders.some((so) => so.status === 'DELIVERED'),
);

const shots = [
  ['01-catalogue', 'customer', '/'],
  ['02-product', 'customer', `/product/${SLUG}`],
  ['03-cart', 'customer', '/cart'],
  ...(delivered ? [['04-order', 'customer', `/order/${delivered.id}`]] : []),
  ['05-seller-dashboard', 'seller', '/dashboard'],
];
try {
  for (const locale of ['fr', 'ar']) {
    for (const [name, actor, path] of shots) {
      const context = await browser.newContext({
        viewport: { width: 360, height: 640 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      await page.goto(APP);
      await page.evaluate(
        ([value, who, lang]) => {
          localStorage.setItem('atlas.locale', lang);
          localStorage.setItem('atlas.session', JSON.stringify({ token: value, actor: who }));
        },
        [actor === 'seller' ? seller : customer, actor, locale],
      );
      await page.goto(`${APP}${path}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(2500);
      await page.screenshot({ path: join(OUT, locale, `${name}.png`) });
      await context.close();
      console.log(`${locale}/${name}.png`);
    }
  }
} finally {
  if (added) {
    const cart = await call('/api/v1/cart', customer);
    await call(
      `/api/v1/cart/items/${offerId}`,
      customer,
      { quantity: 0, expectedVersion: cart.version },
      'PUT',
    );
  }
  await browser.close();
}
