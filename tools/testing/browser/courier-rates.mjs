// Courier price import on the local stack (Seller Center 3002, API 3003, local database): a
// ready import with synthetic EcoTrack-style prices (Alger 450 DA, stop desk 300 DA; Oran 650 DA;
// nothing else) is seeded for the local test shop, the Delivery page previews it, the seller
// applies it, and shoppers see those prices. The shop's delivery settings are restored after,
// and the seeded courier account removed. No request reaches a real courier.
//
// Run from a folder where `playwright` is installed:
//   node --env-file=/path/to/Amazon/.env.local courier-rates.mjs /path/to/Amazon <output dir>
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.argv[2];
const OUT = process.argv[3];
const SC = 'http://127.0.0.1:3002';
const API = 'http://127.0.0.1:3003';
const pg = createRequire(join(ROOT, 'packages/database/package.json'))('pg');
if (!['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL).hostname))
  throw new Error('local database only');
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
  return { status: response.status, body: await response.json().catch(() => null) };
};

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
// The local test shop (first synthetic catalogue seller).
const sellerId = '10000000-0000-4000-8000-000000000001';
if (!sellerId) throw new Error('local test shop not found');
const snapshot = (await api('/api/v1/seller/delivery')).body.items;
const seededAccount = await db.query(
  `INSERT INTO sellers.courier_accounts (seller_id, provider, host, credentials, connected_by)
   VALUES ($1, 'ecotrack', 'demo.ecotrack.dz', $2, $3) ON CONFLICT DO NOTHING RETURNING seller_id`,
  [sellerId, randomBytes(48), randomUUID()],
);
const none = { home: null, desk: null, communes: null };
const fetched = Object.fromEntries(Array.from({ length: 58 }, (_, i) => [i + 1, none]));
fetched[16] = { home: 450, desk: 300, communes: null };
fetched[31] = { home: 650, desk: null, communes: null };
await db.query(
  `UPDATE sellers.courier_rate_imports SET status = 'FAILED', failure = 'REPLACED',
     updated_at = clock_timestamp() WHERE seller_id = $1 AND status IN ('FETCHING', 'READY')`,
  [sellerId],
);
await db.query(
  `INSERT INTO sellers.courier_rate_imports (seller_id, provider, from_wilaya, status, pending, fetched)
   VALUES ($1, 'ecotrack', '16', 'READY', '{}', $2)`,
  [sellerId, JSON.stringify(fetched)],
);
const destinations = (await api('/api/v1/delivery/destinations')).body.items;
const fee = async (code) => {
  const id = destinations.find((d) => d.code === code)?.id;
  return (await api(`/api/v1/delivery/fees?destinationId=${id}&sellerIds=${sellerId}`)).body
    .items[0];
};

const browser = await chromium.launch();
const page = await (
  await browser.newContext({ viewport: { width: 1280, height: 1000 } })
).newPage();
try {
  await page.goto(`${SC}/local-login`);
  await page
    .locator('form:has(input[value=seller]) button[type=submit], button[value=seller]')
    .first()
    .click();
  await page.waitForTimeout(2000);
  await check('the Delivery page previews the courier prices before applying', async () => {
    await page.goto(`${SC}/delivery?lang=fr`);
    const card = page.locator('article:has(#courier-rates-title)');
    await card.getByText('Ce qui va changer').waitFor({ timeout: 15000 });
    await card.locator('summary', { hasText: 'Prix par wilaya' }).click();
    const alger = card.locator('tr', { hasText: '16 ·' });
    expect(/450/.test(await alger.innerText()), await alger.innerText());
    expect(/300/.test(await alger.innerText()), 'stop desk price');
    await page.screenshot({ path: join(OUT, 'courier-rates-preview.png'), fullPage: true });
    // Not applied yet: shoppers still see the previous settings.
    expect((await fee('ons2021-1601'))?.shippingFeeMinor !== 45000, 'applied before the click');
  });
  await check('applying sets the prices shoppers see, unserved wilayas off', async () => {
    const card = page.locator('article:has(#courier-rates-title)');
    await card.locator('button', { hasText: 'Appliquer ces tarifs' }).click();
    await card.getByText('Tarifs appliqués.').waitFor({ timeout: 20000 });
    const alger = await fee('ons2021-1601');
    expect(alger.available && alger.shippingFeeMinor === 45000, JSON.stringify(alger));
    expect(alger.stopDeskFeeMinor === 30000, 'stop desk');
    expect((await fee('ons2021-3101')).shippingFeeMinor === 65000, 'Oran');
    expect((await fee('ons2021-0101')).available === false, 'Adrar still delivered');
    await page.screenshot({ path: join(OUT, 'courier-rates-applied.png'), fullPage: true });
  });
} finally {
  await browser.close();
  // Restore the shop's delivery settings: earlier rows as they were, new rows inert.
  const before = new Map(snapshot.map((rate) => [rate.destination.id, rate]));
  for (const rate of (await api('/api/v1/seller/delivery')).body.items) {
    const old = before.get(rate.destination.id);
    const wilaya = rate.destination.kind === 'WILAYA';
    const body = old
      ? {
          enabled: old.enabled,
          shippingFeeMinor: old.shippingFeeMinor,
          codCollector: old.codCollector,
          ...(wilaya
            ? { stopDeskFeeMinor: old.stopDeskFeeMinor ?? null }
            : { useWilayaRate: Boolean(old.useWilayaRate) }),
          ...(old.deliveryDays ? { deliveryDays: old.deliveryDays } : {}),
        }
      : {
          enabled: false,
          shippingFeeMinor: rate.shippingFeeMinor,
          codCollector: rate.codCollector,
          ...(wilaya ? { stopDeskFeeMinor: null } : { useWilayaRate: true }),
        };
    const saved = await api(`/api/v1/seller/delivery/${rate.destination.id}`, {
      ...body,
      expectedVersion: rate.version,
    });
    if (saved.status >= 300) console.log('restore', rate.destination.code, saved.status);
  }
  if (seededAccount.rowCount)
    await db.query(
      `DELETE FROM sellers.courier_accounts WHERE seller_id = $1 AND host = 'demo.ecotrack.dz'`,
      [sellerId],
    );
  await db.end();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
