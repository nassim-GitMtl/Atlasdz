// Seller "Mettre en avant" on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local demo seller and staff, API session cookies), with automatic start on: a
// pack planned for tomorrow shows its three places as "Prévue" and is cancelled whole; a pack
// started now runs at once with its results; renewal at the end is turned on and off. Computer
// and phone; axe and horizontal overflow. Everything it starts is stopped at the end.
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
const before = (await call(admin, '/api/v1/admin/billing')).settings;
await call(admin, '/api/v1/admin/billing/settings', { ...before, autoStart: true });
// A second product in stock, so the shop tests' promotions on the first are left alone.
const offers = (await call(seller, '/api/v1/seller/offers')).items.filter(
  (o) => o.status === 'APPROVED' && o.availableQuantity > 0,
);
const offer = offers[1] ?? offers[0];
const mine = async () =>
  (await call(seller, '/api/v1/seller/billing')).promotions.filter(
    (p) => p.offerId === offer.id && p.kind !== 'SHOP',
  );
const clear = async () => {
  for (const p of await mine()) {
    if (p.status === 'ACTIVE')
      await call(admin, `/api/v1/admin/billing/promotions/${p.promotionId}/stop`, {});
    if (p.status === 'REQUESTED' || p.status === 'SCHEDULED')
      await call(seller, `/api/v1/seller/billing/promotions/${p.promotionId}/cancel`, {}).catch(
        () => {},
      );
  }
};
await clear();
const product = (await call(seller, '/api/v1/seller/products/catalog')).items.find(
  (p) => p.id === offer.productId,
);
const title = product.title.fr;
const browser = await chromium.launch();
try {
  for (const [label, viewport] of [
    ['computer', { width: 1366, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({ viewport, locale: 'fr-FR' });
    await context.addCookies([
      { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
      { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    const cards = () => page.locator('.promote-card', { hasText: title });
    const launch = async (startsOn) => {
      await page.goto(`${SC}/promote?lang=fr`, { waitUntil: 'networkidle' });
      await page.selectOption('#promote-offer', offer.id);
      await page.locator('.promote-place', { hasText: 'Pack visibilité' }).click();
      await page.locator('.promote-chip', { hasText: '3 jours' }).click();
      if (startsOn) await page.fill('#promote-start', startsOn);
      await page.getByRole('button', { name: 'Lancer la mise en avant' }).click();
      await page.getByText('C’est noté.').waitFor({ timeout: 15000 });
      await page.reload({ waitUntil: 'networkidle' });
    };

    await check(`${label}: a pack planned for tomorrow waits, and is cancelled whole`, async () => {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(
        new Date(),
      );
      const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000)
        .toISOString()
        .slice(0, 10);
      await launch(tomorrow);
      expect((await cards().filter({ hasText: 'Prévue' }).count()) === 3, 'three planned');
      await cards()
        .filter({ hasText: 'Prévue' })
        .first()
        .getByRole('button', { name: 'Annuler' })
        .click();
      await page.waitForTimeout(1500);
      await page.reload({ waitUntil: 'networkidle' });
      expect((await cards().filter({ hasText: 'Prévue' }).count()) === 0, 'all cancelled');
    });

    await check(`${label}: a pack starts at once, with results and renewal`, async () => {
      await launch(null);
      const running = cards().filter({ hasText: 'En cours' });
      expect((await running.count()) === 3, `running ${await running.count()}`);
      const first = running.first();
      for (const word of ['Vues', 'Clics', 'Commandes', 'Ventes'])
        await first.locator('dt', { hasText: word }).waitFor();
      await first.getByRole('button', { name: 'Renouveler automatiquement' }).click();
      await page.waitForTimeout(1500);
      await page.reload({ waitUntil: 'networkidle' });
      await cards()
        .filter({ hasText: 'En cours' })
        .first()
        .getByRole('button', { name: 'Arrêter le renouvellement' })
        .waitFor({ timeout: 15000 });
      const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(
        scan.violations.length === 0,
        scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '),
      );
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow <= 0, `overflow ${overflow}px`);
    });
    await clear();
    await context.close();
  }
} finally {
  await clear().catch(() => {});
  await call(admin, '/api/v1/admin/billing/settings', before).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
