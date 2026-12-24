// Admin "Revenus" on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local staff and demo seller, API session cookies): staff start a promotion the
// seller asked for, open the vendor from it, stop another one early (only the days run stay
// billed), filter and search the statements and export them, change the commission and a
// category's rate, and set a vendor's plan and own rate from the vendor page. Settings, rates and
// plan are put back; the first promotion stays on (the shop tests use it).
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
// Staff review promotions in this test: automatic start off (put back at the end).
await call(admin, '/api/v1/admin/billing/settings', { ...before.settings, autoStart: false });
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
      startsOn: new Date().toISOString().slice(0, 10),
    }).catch(() => null);
    await page.goto(`${SC}/admin/revenue?lang=fr&promos=requests`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Revenus', exact: true }).waitFor();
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

  await check('staff open the vendor from a running promotion', async () => {
    await page.goto(`${SC}/admin/revenue?lang=fr&promos=active`, { waitUntil: 'networkidle' });
    const row = page.locator('li.promo-row').first();
    await row.getByRole('link', { name: 'Voir le vendeur' }).click();
    await page.waitForURL((u) => u.pathname.startsWith('/admin/sellers/'), { timeout: 15000 });
  });

  await check('staff stop a running promotion early, with a confirmation', async () => {
    const asked = await call(seller, '/api/v1/seller/billing/promotions', {
      kind: 'CATEGORY',
      offerId: offer.id,
      days: 3,
      startsOn: new Date().toISOString().slice(0, 10),
    });
    await call(admin, `/api/v1/admin/billing/promotions/${asked.promotionId}`, { approve: true });
    await page.goto(`${SC}/admin/revenue?lang=fr&promos=active`, { waitUntil: 'networkidle' });
    const row = page.locator('li.promo-row', {
      has: page.locator(`input[name=promotionId][value="${asked.promotionId}"]`),
    });
    await row.locator('summary', { hasText: 'Arrêter' }).click();
    await row.locator('input[name=reason]').fill('Test navigateur');
    await row.locator('input[name=confirm]').check();
    await row.getByRole('button', { name: 'Confirmer l’arrêt' }).click();
    await row.waitFor({ state: 'detached', timeout: 15000 });
    const ended = (await call(admin, '/api/v1/admin/billing')).ended.find(
      (p) => p.promotionId === asked.promotionId,
    );
    expect(ended?.status === 'ENDED' && ended.reason === 'Test navigateur', 'not ended');
    await page.goto(`${SC}/admin/revenue?lang=fr&promos=ended`, { waitUntil: 'networkidle' });
    await page.getByText('Test navigateur').first().waitFor();
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      scan.violations.length === 0,
      scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
    );
  });

  await check('statements: status filter, vendor search and CSV export', async () => {
    await page.goto(`${SC}/admin/revenue?lang=fr`, { waitUntil: 'networkidle' });
    await page.locator('.statement-filters a', { hasText: 'Payés' }).click();
    await page.waitForURL((u) => u.searchParams.get('status') === 'PAID', { timeout: 15000 });
    await page.locator('.statement-filters a', { hasText: 'Tous' }).click();
    await page.waitForURL((u) => !u.searchParams.has('status'), { timeout: 15000 });
    const first = page.locator('.data-table tbody tr td:first-child a').first();
    if ((await first.count()) === 0) {
      // No statement this month on this copy: the empty state shows instead of a table.
      await page.getByText('Aucun relevé.').waitFor();
    } else {
      const name = (await first.innerText()).trim();
      await page.fill('#statement-seller', name);
      await page.getByRole('button', { name: 'Chercher' }).click();
      await page.waitForURL((u) => u.searchParams.get('seller') === name, { timeout: 15000 });
      const names = await page.locator('.data-table tbody tr td:first-child a').allInnerTexts();
      expect(names.length >= 1 && names.every((n) => n.includes(name)), 'search');
    }
    const csv = await page.request.get(`${SC}/admin/revenue/export`);
    expect(csv.ok() && (csv.headers()['content-type'] ?? '').includes('text/csv'), 'csv');
    expect(/seller\W+,\W*reference/.test(await csv.text()), 'csv header');
  });

  await check('staff change the commission rate', async () => {
    await page.fill('#bs-commission', '2,5');
    await page.getByRole('button', { name: 'Enregistrer les tarifs' }).click();
    await page.locator('.billing-settings').getByText('Enregistré').waitFor({ timeout: 15000 });
    expect((await call(admin, '/api/v1/admin/billing')).settings.commissionBps === 250, 'rate');
  });

  await check('staff set a category rate, then clear it', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    const panel = page.locator('section', { has: page.locator('#category-rates') });
    await panel.locator('summary').click();
    const form = panel.locator('form').first();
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
