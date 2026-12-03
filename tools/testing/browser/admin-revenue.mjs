// Admin "Revenus" on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local staff and demo seller, API session cookies): staff start a promotion the
// seller asked for, change the commission and a category's rate, and set a vendor's plan and
// own rate from the vendor page. Settings, rates and plan are put back; the promotion stays on
// (the shop tests use it).
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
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
const admin = await session('admin');
const seller = await session('seller');
const call = async (token, path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${path} ${response.status} ${await response.text()}`);
  return response.json();
};
const before = await call(admin, '/api/v1/admin/billing');
const offer = (await call(seller, '/api/v1/seller/offers')).items.find(
  (o) => o.status === 'APPROVED' && o.availableQuantity > 0,
);
const sellerId = offer.sellerId;
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1366, height: 900 },
  locale: 'fr-FR',
});
await context.addCookies([
  { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
  { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
]);
const page = await context.newPage();
try {
  await check('staff start a promotion the seller asked for', async () => {
    const asked = await call(seller, '/api/v1/seller/billing/promotions', {
      kind: 'SEARCH',
      offerId: offer.id,
      days: 3,
    }).catch(() => null);
    await page.goto(`${SC}/admin/revenue?lang=fr`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Revenus' }).waitFor();
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      scan.violations.length === 0,
      scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
    );
    if (asked) {
      const row = page.locator('li', {
        has: page.locator(`input[name=promotionId][value="${asked.promotionId}"]`),
      });
      await row.getByRole('button', { name: 'Valider' }).click();
      // Started: it leaves the waiting list.
      await row.waitFor({ state: 'detached', timeout: 15000 });
      const now = (await call(seller, '/api/v1/seller/billing')).promotions.find(
        (p) => p.promotionId === asked.promotionId,
      );
      expect(now?.status === 'ACTIVE', `status ${now?.status}`);
    }
  });

  await check('staff change the commission rate', async () => {
    await page.fill('#bs-commission', '2,5');
    await page.getByRole('button', { name: 'Enregistrer les tarifs' }).click();
    await page.locator('.billing-settings').getByText('Enregistré').waitFor({ timeout: 15000 });
    expect((await call(admin, '/api/v1/admin/billing')).settings.commissionBps === 250, 'rate');
  });

  await check('staff set a category rate, then clear it', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    const form = page
      .locator('section', { has: page.locator('#category-rates') })
      .locator('form')
      .first();
    const id = await form.locator('input[name=categoryId]').getAttribute('value');
    await form.locator('input[name=commission]').fill('7');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.getByText('Enregistré').waitFor({ timeout: 15000 });
    const rates = (await call(admin, '/api/v1/admin/billing')).categoryRates;
    expect(
      rates.some((r) => r.categoryId === id && r.commissionBps === 700),
      'category rate',
    );
    await call(admin, `/api/v1/admin/billing/categories/${id}`, { commissionBps: null });
  });

  await check('staff set a vendor’s plan and own rate from the vendor page', async () => {
    await page.goto(`${SC}/admin/sellers/${sellerId}?lang=fr`, { waitUntil: 'networkidle' });
    const form = page.locator('form', { has: page.locator('select[name=plan]') });
    await form.locator('select[name=plan]').selectOption('PRO');
    await form.locator('input[name=commission]').fill('1');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.getByText('Enregistré').waitFor({ timeout: 15000 });
    const shop = await call(admin, `/api/v1/admin/billing/sellers/${sellerId}`);
    expect(shop.plan === 'PRO' && shop.sellerCommissionBps === 100, JSON.stringify(shop.plan));
  });
} finally {
  await call(admin, '/api/v1/admin/billing/settings', before.settings).catch(() => {});
  await call(admin, `/api/v1/admin/billing/sellers/${sellerId}`, {
    plan: 'FREE',
    commissionBps: null,
  }).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
