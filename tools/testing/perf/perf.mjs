// Latency on the local stack pointed at the atlas_perf volume database.
const API = 'http://127.0.0.1:3003';
const SHOP = 'http://127.0.0.1:3001';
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
const auth = (t) => ({ headers: { authorization: `Bearer ${t}` } });
const list = await (await fetch(`${API}/api/v1/catalog/products?limit=1`)).json();
const slug = list.items[0].slug;
const orders = await (await fetch(`${API}/api/v1/seller/orders`, auth(seller))).json();
const so = orders.items?.[0];
const targets = [
  ['catalogue page 1', `${API}/api/v1/catalog/products?limit=24`],
  ['catalogue search', `${API}/api/v1/catalog/products?limit=24&query=friteuse`],
  ['catalogue page 150', `${API}/api/v1/catalog/products?limit=24&page=150`],
  [
    'price sort + in stock',
    `${API}/api/v1/catalog/products?limit=24&sort=price-asc&available=true`,
  ],
  [
    'delivered to commune',
    `${API}/api/v1/catalog/products?limit=24&deliversTo=80000000-0000-4000-8000-000000000003`,
  ],
  ['product page', `${API}/api/v1/catalog/products/${slug}`],
  ['categories', `${API}/api/v1/catalog/categories`],
  ['seller orders (latest 100)', `${API}/api/v1/seller/orders`, seller],
  ['seller order detail', `${API}/api/v1/seller/orders/${so?.id}`, seller],
  ['seller offers', `${API}/api/v1/seller/offers`, seller],
  ['customer orders (50)', `${API}/api/v1/orders`, customer],
  ['customer order detail', `${API}/api/v1/orders/${so?.orderId}`, customer],
  ['shop home (SSR)', `${SHOP}/`],
  ['shop search (SSR)', `${SHOP}/search?query=friteuse`],
  ['shop product (SSR)', `${SHOP}/product/${slug}`],
];
const time = async (url, token) => {
  const t = performance.now();
  const r = await fetch(url, token ? auth(token) : {});
  const body = await r.arrayBuffer();
  return { ms: performance.now() - t, status: r.status, bytes: body.byteLength };
};
const pct = (xs, p) =>
  xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];
console.log('endpoint | status | KB | seq p50 | seq p95 | 20-conc p50 | 20-conc p95');
for (const [name, url, token] of targets) {
  await time(url, token);
  const seq = [];
  let last;
  for (let i = 0; i < 20; i += 1) {
    last = await time(url, token);
    seq.push(last.ms);
  }
  const conc = [];
  for (let b = 0; b < 3; b += 1) {
    const batch = await Promise.all(Array.from({ length: 20 }, () => time(url, token)));
    conc.push(...batch.map((x) => x.ms));
  }
  console.log(
    `${name} | ${last.status} | ${(last.bytes / 1024).toFixed(0)} | ${pct(seq, 50).toFixed(0)} | ${pct(seq, 95).toFixed(0)} | ${pct(conc, 50).toFixed(0)} | ${pct(conc, 95).toFixed(0)}`,
  );
}
