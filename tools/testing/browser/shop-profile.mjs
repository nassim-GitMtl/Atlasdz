// Ma boutique and À valider › Profils on the local stack (Seller Center 3002 or ATLAS_SELLER_URL,
// API 3003 or ATLAS_API_URL, local demo seller and staff): the seller sends a new description,
// the shop page keeps the old one, staff see old and new and approve, the shop page shows it;
// the original text is put back the same way. Phone and computer; axe.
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
const seller = await session('seller');
const admin = await session('admin');
const call = (token, path, body) =>
  fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then((r) => r.json());
const clean = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};
const original = (await call(seller, '/api/v1/seller/profile')).current;
const sellerId = (await call(seller, '/api/v1/seller/account')).sellerId;
const slug = (await (await fetch(`${API}/api/v1/catalog/products?limit=100`)).json()).items
  .flatMap((p) => p.offers)
  .find((o) => o.seller.id === sellerId).seller.slug;
const publicDescription = async () =>
  (await (await fetch(`${API}/api/v1/catalog/sellers/${slug}`)).json()).description.fr;

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    const marker = `Texte de test ${label} ${Date.now().toString(36)} — description assez longue.`;
    await check(
      `${label}: the seller sends a change; the shop page keeps the old text`,
      async () => {
        const context = await browser.newContext(options);
        await context.addCookies([
          { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
          { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
        ]);
        const page = await context.newPage();
        await page.goto(`${SC}/shop?lang=fr`, { waitUntil: 'load' });
        await page.locator('textarea[name=descriptionFr]').waitFor({ timeout: 15000 });
        await clean(page, 'shop');
        await page.fill('textarea[name=descriptionFr]', marker);
        await page.getByRole('button', { name: 'Envoyer pour validation' }).click();
        await page.getByText('En attente de validation').first().waitFor({ timeout: 15000 });
        expect((await publicDescription()) !== marker, 'published before approval');
        await page.screenshot({ path: `shop-profile-${label}.png`, fullPage: true });
        await context.close();
      },
    );
    await check(`${label}: staff compare and approve; the shop page shows it`, async () => {
      const context = await browser.newContext(options);
      await context.addCookies([
        { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
        { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
        { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
      ]);
      const page = await context.newPage();
      await page.goto(`${SC}/admin/profiles?lang=fr`, { waitUntil: 'load' });
      const card = page.locator('.profile-change', { hasText: marker });
      await card.waitFor({ timeout: 15000 });
      await card.locator('.is-changed', { hasText: marker }).waitFor();
      await clean(page, 'profiles');
      await page.screenshot({ path: `profile-queue-${label}.png`, fullPage: true });
      await card.getByRole('button', { name: 'Valider et publier' }).click();
      for (let i = 0; i < 40 && (await publicDescription()) !== marker; i++)
        await page.waitForTimeout(250);
      expect((await publicDescription()) === marker, 'not published');
      await context.close();
    });
  }
} finally {
  // Put the original text back the same way.
  await call(seller, '/api/v1/seller/profile', {
    name: original.name,
    description: original.description,
  });
  const items = (await call(admin, '/api/v1/admin/profile-changes')).items ?? [];
  for (const item of items.filter((i) => i.sellerId === sellerId))
    await call(admin, `/api/v1/admin/profile-changes/${item.id}/approve`, {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
