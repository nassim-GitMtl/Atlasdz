// Courier accounts on the local stack (Seller Center 3002, API 3003): the Delivery page offers
// to connect Yalidine or EcoTrack, the token field is masked, a host outside ecotrack.dz is
// refused before anything is sent, a wilaya rate saves a stop desk fee (restored after), and the
// order page points to the Delivery page when no courier is connected. No request reaches a
// real courier; synthetic data only.
import { chromium } from 'playwright';

const SC = 'http://127.0.0.1:3002';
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
for (let attempt = 0; attempt < 30; attempt += 1) {
  const ready = await Promise.all([fetch(`${SC}/`), fetch(`${API}/health/live`)]).then(
    (responses) => responses.every((r) => r.status < 500),
    () => false,
  );
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
const token = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;
const api = (path) => fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });

await check('API: the seller lists courier accounts (none yet)', async () => {
  const response = await api('/api/v1/seller/couriers');
  expect(response.status === 200, `status ${response.status}`);
  const body = await response.json();
  expect(Array.isArray(body.items), 'no items');
});

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.goto(`${SC}/local-login`);
await page
  .locator('form:has(input[value=seller]) button[type=submit], button[value=seller]')
  .first()
  .click();
await page.waitForTimeout(2000);

await check('Delivery page: courier card with Yalidine and EcoTrack', async () => {
  await page.goto(`${SC}/delivery?lang=fr`);
  const card = page.locator('article:has(#couriers-title)');
  await card.waitFor({ timeout: 10_000 });
  const text = await card.innerText();
  expect(text.includes('Relier Yalidine') && text.includes('Relier EcoTrack'), text.slice(0, 200));
  await card.locator('summary', { hasText: 'Yalidine' }).click();
  expect(
    (await page.locator('#courier-yalidine-token').getAttribute('type')) === 'password',
    'token not masked',
  );
  expect((await page.locator('#courier-yalidine-from option').count()) > 0, 'no wilayas');
});

await check('Delivery page: a host outside ecotrack.dz is refused, nothing sent', async () => {
  const card = page.locator('article:has(#couriers-title)');
  await card.locator('summary', { hasText: 'EcoTrack' }).click();
  await page.fill('#courier-ecotrack-host', 'evil.example');
  await page.fill('#courier-ecotrack-token', 'not-a-real-token');
  await card.locator('details:has(#courier-ecotrack-host) button[type=submit]').click();
  await card.locator('[role=alert]').waitFor({ timeout: 10_000 });
  const listed = await (await api('/api/v1/seller/couriers')).json();
  expect(listed.items.length === 0, 'an account was saved');
});

await check(
  'Delivery page: a wilaya offers stop desk at its own fee (restored after)',
  async () => {
    await page.goto(`${SC}/delivery?lang=fr`);
    const wilaya = await page.locator('#delivery-wilaya').inputValue();
    const rateOf = async () =>
      (await (await api('/api/v1/seller/delivery')).json()).items.find(
        (r) => r.destination.id === wilaya,
      );
    const before = await rateOf();
    const card = page.locator('article', { has: page.locator(`#stop-desk-${wilaya}`) });
    await card.locator('input[name=enabled]').check();
    await page.fill(`#fee-${wilaya}`, '600');
    await page.selectOption(`#collector-${wilaya}`, 'SELLER');
    await page.fill(`#stop-desk-${wilaya}`, '350');
    await card.getByLabel(/Je confirme/).check();
    await card.getByRole('button', { name: 'Enregistrer ce tarif' }).click();
    let saved;
    for (let i = 0; i < 20 && saved?.stopDeskFeeMinor !== 35000; i += 1) {
      await page.waitForTimeout(500);
      saved = await rateOf();
    }
    expect(saved?.stopDeskFeeMinor === 35000, `stop desk fee ${saved?.stopDeskFeeMinor}`);
    const restored = await fetch(`${API}/api/v1/seller/delivery/${wilaya}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedVersion: saved.version,
        enabled: before?.enabled ?? false,
        shippingFeeMinor: before?.shippingFeeMinor ?? 0,
        codCollector: before?.codCollector ?? 'SELLER',
        stopDeskFeeMinor: before?.stopDeskFeeMinor ?? null,
      }),
    });
    expect(restored.ok, `restore ${restored.status}`);
  },
);

await check(
  'Delivery page: a commune following its wilaya says so instead of a greyed form',
  async () => {
    await page.goto(`${SC}/delivery?lang=fr`);
    const card = page.locator('article:has(input[name=useWilayaRate])').first();
    await card.locator('summary').click();
    const follows = card.locator('input[name=useWilayaRate]');
    expect(await follows.isChecked(), 'commune does not follow the wilaya by default');
    const hint = await card.locator('[role=status]').innerText();
    expect(/Suit le tarif de la wilaya|Non desservie/.test(hint), `hint: ${hint}`);
    expect((await card.locator('input[name=fee]').count()) === 0, 'greyed form still shown');
    await follows.uncheck();
    await card.locator('input[name=fee]').waitFor({ timeout: 5000 });
    await page.screenshot({ path: 'delivery-commune.png', fullPage: false });
  },
);

await check('Delivery page in Arabic: the card is translated', async () => {
  await page.goto(`${SC}/delivery?lang=ar`);
  expect((await page.locator('#couriers-title').innerText()).includes('شركة التوصيل'), 'not AR');
});

// Live orders exist only with live checkout; the API side of that case is in the integration test.
await check('Order page: no parcel for a test order; Delivery hint on a live one', async () => {
  const orders = await (await api('/api/v1/seller/orders')).json();
  const order = (orders.items ?? []).find(
    (o) => o.dataClass === 'live' && ['ACCEPTED', 'PREPARING'].includes(o.status),
  );
  const synthetic = (orders.items ?? []).find((o) => o.dataClass !== 'live');
  expect(order || synthetic, 'no order in the local data');
  if (order) {
    await page.goto(`${SC}/orders/${order.id}?lang=fr`);
    await page.getByText('Reliez votre compte transporteur').waitFor({ timeout: 10_000 });
  }
  if (synthetic) {
    await page.goto(`${SC}/orders/${synthetic.id}?lang=fr`);
    await page.locator('h1').waitFor();
    expect((await page.getByText('Reliez votre compte transporteur').count()) === 0, 'test order');
  }
});

await browser.close();
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
