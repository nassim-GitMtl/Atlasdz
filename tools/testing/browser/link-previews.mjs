// Link previews on the local stack (shop 3001 with CUSTOMER_WEB_ORIGIN set, API 3003): a product
// and a store page fetched like WhatsApp's and Facebook's crawlers carry Open Graph tags (title,
// price line, absolute image), and the image they point to loads as JPEG or PNG under 600 KB.
// Read-only.
const SHOP = process.env.ATLAS_SHOP_URL ?? 'http://127.0.0.1:3001';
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
const meta = (html, key) => {
  const tag = html.match(
    new RegExp(`<meta[^>]+(?:property|name)="${key.replace(':', '\\:')}"[^>]*>`, 'i'),
  )?.[0];
  const value = tag?.match(/content="([^"]*)"/)?.[1];
  return value
    ?.replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"');
};
const crawl = async (path, agent) => {
  const response = await fetch(`${SHOP}${path}`, {
    headers: { 'user-agent': agent, 'accept-language': 'fr' },
  });
  expect(response.ok, `${path} → ${response.status}`);
  return response.text();
};
const image = async (url) => {
  const response = await fetch(url);
  expect(response.ok, `image ${url} → ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  const bytes = (await response.arrayBuffer()).byteLength;
  expect(/^image\/(jpeg|png)$/.test(type), `image type ${type}`);
  expect(bytes > 0 && bytes < 600_000, `image size ${bytes}`);
};

const products = await (await fetch(`${API}/api/v1/catalog/products?limit=50`)).json();
const items = products.items ?? [];
const withPhoto = items.find((p) => p.imageUrl?.startsWith('/media/')) ?? items[0];

await check('product page: title, price line and an absolute image for WhatsApp', async () => {
  const html = await crawl(`/product/${withPhoto.slug}`, 'WhatsApp/2.24.1 A');
  const title = meta(html, 'og:title');
  const description = meta(html, 'og:description') ?? '';
  const img = meta(html, 'og:image') ?? '';
  expect(title, 'no og:title');
  expect(/DA/.test(description) && /Paiement à la livraison/.test(description), description);
  expect(img.startsWith('http'), `og:image not absolute: ${img}`);
  if (withPhoto.imageUrl.startsWith('/media/')) expect(img.endsWith('-share.jpg'), img);
  expect(meta(html, 'product:price:currency') === 'DZD', 'no price currency');
  expect(meta(html, 'twitter:card') === 'summary_large_image', 'no large card');
  await image(img);
});

await check('store page: name, description and an image for Facebook', async () => {
  const product = await (await fetch(`${API}/api/v1/catalog/products/${withPhoto.slug}`)).json();
  const store = product.offers[0].seller.slug;
  const html = await crawl(`/store/${store}`, 'facebookexternalhit/1.1');
  expect(meta(html, 'og:title'), 'no og:title');
  expect(meta(html, 'og:description'), 'no og:description');
  const img = meta(html, 'og:image') ?? '';
  expect(img.startsWith('http'), `og:image not absolute: ${img}`);
  await image(img);
});

await check('home page: the default card', async () => {
  const html = await crawl('/', 'facebookexternalhit/1.1');
  const img = meta(html, 'og:image') ?? '';
  expect(img.endsWith('/og-default.png'), img);
  await image(img);
});

for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
