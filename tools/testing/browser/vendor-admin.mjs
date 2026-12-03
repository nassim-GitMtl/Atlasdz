// Admin vendor page on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003, local
// staff and demo seller, signed in with API session cookies): staff see everything the shop has
// (offers, proposed products, discount codes, delivery prices) and correct it: an offer's price,
// the shop's name, a discount code (off, then deleted), a delivery price. Everything is put back.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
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
const admin = await session('admin');
const seller = await session('seller');
const call = async (token, path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
};
const sellerId = (await call(seller, '/api/v1/seller/offers')).items[0].sellerId;
const detail = () => call(admin, `/api/v1/admin/sellers/${sellerId}/detail`);
const before = await detail();
const offer = before.offers.find((o) => o.status === 'APPROVED' && o.version);
const code = `ADM${Date.now().toString(36).slice(-5).toUpperCase()}`;
await call(seller, '/api/v1/seller/coupons', { code, percentOff: 5, minSubtotalMinor: 0 });
const browser = await chromium.launch();
const open = async (viewport) => {
  const context = await browser.newContext({ viewport, locale: 'fr-FR' });
  await context.addCookies([
    { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
    { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
    { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
  ]);
  const page = await context.newPage();
  await page.goto(`${SC}/admin/sellers/${sellerId}?lang=fr`, { waitUntil: 'networkidle' });
  return page;
};
try {
  const page = await open({ width: 1366, height: 900 });

  await check('the vendor page lists offers, proposed products, codes and delivery', async () => {
    for (const title of ['Produits proposés', 'Codes promo', 'Livraison'])
      await page.getByRole('heading', { name: title }).waitFor({ timeout: 15000 });
    await page.getByText(code).waitFor();
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      scan.violations.length === 0,
      scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
    );
  });

  await check('staff change an offer price from the list', async () => {
    const form = page.locator('form.admin-inline', {
      has: page.locator(`input[name=offerId][value="${offer.offerId}"]`),
    });
    await form.locator('input[name=price]').fill(String(offer.priceMinor / 100 + 1));
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.getByText('Enregistré').waitFor({ timeout: 15000 });
    const now = (await detail()).offers.find((o) => o.offerId === offer.offerId);
    expect(now.priceMinor === offer.priceMinor + 100, `price ${now.priceMinor}`);
  });

  await check('staff correct the shop name', async () => {
    await page.getByText('Modifier le nom et la description').click();
    await page.fill('#shop-name', `${before.seller.name} (corrigé)`);
    await page.locator('form:has(#shop-name)').getByRole('button', { name: 'Enregistrer' }).click();
    await page.locator('form:has(#shop-name)').getByText('Enregistré').waitFor({ timeout: 15000 });
    expect((await detail()).seller.name === `${before.seller.name} (corrigé)`, 'name not saved');
  });

  await check('staff switch a discount code off, then delete it', async () => {
    const row = () => page.locator('li', { hasText: code });
    await row().getByRole('button', { name: 'Désactiver' }).click();
    await page.waitForTimeout(1500);
    expect(
      (await detail()).coupons.find((c) => c.code === code)?.active === false,
      'code still on',
    );
    await page.reload({ waitUntil: 'networkidle' });
    await row().locator('input[type=checkbox][name=confirm]').check();
    await row().getByRole('button', { name: 'Supprimer' }).click();
    await page.waitForTimeout(1500);
    expect(!(await detail()).coupons.some((c) => c.code === code), 'code still there');
  });

  await check('staff change a delivery price', async () => {
    const rate = (await detail()).deliveryRates.find((r) => r.enabled);
    if (!rate) return;
    await page.reload({ waitUntil: 'networkidle' });
    const form = page.locator('form.admin-inline', {
      has: page.locator(`input[name=destinationId][value="${rate.destinationId}"]`),
    });
    await form.locator('input[name=fee]').fill(String(rate.shippingFeeMinor / 100 + 10));
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.getByText('Enregistré').waitFor({ timeout: 15000 });
    const now = (await detail()).deliveryRates.find((r) => r.destinationId === rate.destinationId);
    expect(now.shippingFeeMinor === rate.shippingFeeMinor + 1000, `fee ${now.shippingFeeMinor}`);
    await call(admin, `/api/v1/admin/sellers/${sellerId}/delivery/${rate.destinationId}`, {
      expectedVersion: now.version,
      enabled: true,
      shippingFeeMinor: rate.shippingFeeMinor,
      codCollector: rate.codCollector,
    });
  });

  await check('phone: no sideways scroll', async () => {
    const phone = await open({ width: 390, height: 844 });
    const overflow = await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow <= 0, `overflow ${overflow}px`);
  });
} finally {
  const now = await detail().catch(() => null);
  const current = now?.offers.find((o) => o.offerId === offer.offerId);
  if (current)
    await call(admin, `/api/v1/admin/offers/${offer.offerId}/terms`, {
      priceMinor: offer.priceMinor,
      availableQuantity: current.availableQuantity,
      expectedVersion: current.version,
    }).catch(() => {});
  await call(admin, `/api/v1/admin/sellers/${sellerId}/profile`, {
    name: before.seller.name,
    descriptionFr: before.seller.description.fr,
    descriptionAr: before.seller.description.ar,
  }).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
