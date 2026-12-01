// Share buttons on the local stack (shop 3001 with CUSTOMER_WEB_ORIGIN set, app web export on
// 8090, API 3003): product and store pages offer WhatsApp and Facebook links to their canonical
// address in the reader's language; "Share" copies the link where the share sheet is missing;
// the bar fits a phone screen; the app's store screen shares the store's shop page. Read-only.
import { chromium } from 'playwright';

const SHOP = process.env.ATLAS_SHOP_URL ?? 'http://127.0.0.1:3001';
const APP = process.env.ATLAS_APP_URL ?? 'http://127.0.0.1:8090';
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

const product = (await (await fetch(`${API}/api/v1/catalog/products?limit=1`)).json()).items[0];
const detail = await (await fetch(`${API}/api/v1/catalog/products/${product.slug}`)).json();
const store = detail.offers[0].seller;

const links = async (page) => {
  const bar = page.locator('.share-bar').first();
  await bar.waitFor({ timeout: 15000 });
  const whatsapp = await bar.locator('a[href^="https://wa.me/"]').getAttribute('href');
  const facebook = await bar
    .locator('a[href^="https://www.facebook.com/sharer/"]')
    .getAttribute('href');
  return {
    text: new URL(whatsapp).searchParams.get('text'),
    shared: new URL(facebook).searchParams.get('u'),
  };
};

const browser = await chromium.launch();
try {
  await check('product page: WhatsApp and Facebook links to the canonical address', async () => {
    const page = await browser.newPage();
    await page.goto(`${SHOP}/product/${product.slug}?lang=fr`);
    const { text, shared } = await links(page);
    expect(shared === `${SHOP}/product/${product.slug}`, `facebook u=${shared}`);
    expect(text.endsWith(`\n${shared}`) && text.length > shared.length + 1, `text ${text}`);
    await page.close();
  });

  await check('Arabic product page shares the Arabic address', async () => {
    const page = await browser.newPage();
    await page.goto(`${SHOP}/product/${product.slug}?lang=ar`);
    const { shared } = await links(page);
    expect(shared === `${SHOP}/product/${product.slug}?lang=ar`, `facebook u=${shared}`);
    await page.close();
  });

  await check('store page: share links to the store', async () => {
    const page = await browser.newPage();
    await page.goto(`${SHOP}/store/${store.slug}`);
    const { text, shared } = await links(page);
    expect(shared === `${SHOP}/store/${store.slug}`, `facebook u=${shared}`);
    expect(text.startsWith(store.name), `text ${text}`);
    await page.close();
  });

  await check('"Partager" copies the link where the share sheet is missing', async () => {
    const context = await browser.newContext();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SHOP });
    await context.addInitScript(() => {
      delete Navigator.prototype.share;
    });
    const page = await context.newPage();
    await page.goto(`${SHOP}/product/${product.slug}`);
    await page.locator('.share-bar').getByRole('button', { name: 'Partager' }).click();
    await page.getByText('Lien copié.').waitFor({ timeout: 5000 });
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied === `${SHOP}/product/${product.slug}`, `copied ${copied}`);
    await context.close();
  });

  await check('the share bar fits a 360 px phone screen', async () => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
      isMobile: true,
    });
    const page = await context.newPage();
    for (const path of [`/product/${product.slug}?lang=ar`, `/store/${store.slug}`]) {
      await page.goto(`${SHOP}${path}`);
      await page.locator('.share-bar').first().waitFor();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow <= 0, `${path} overflows by ${overflow}px`);
    }
    await context.close();
  });

  await check('app store screen shares the store page', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      window.__shared = [];
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: async (data) => {
          window.__shared.push(data);
        },
      });
      localStorage.setItem('atlas.locale', 'ar');
    });
    const page = await context.newPage();
    await page.goto(`${APP}/store/${store.slug}`);
    await page.getByRole('button', { name: 'مشاركة' }).first().click({ timeout: 20000 });
    await page.waitForFunction(() => window.__shared.length > 0, null, { timeout: 5000 });
    const data = await page.evaluate(() => window.__shared[0]);
    const message = `${data.text ?? ''} ${data.url ?? ''}`;
    expect(message.includes(`${SHOP}/store/${store.slug}?lang=ar`), message);
    await context.close();
  });
} finally {
  await browser.close();
}

for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
