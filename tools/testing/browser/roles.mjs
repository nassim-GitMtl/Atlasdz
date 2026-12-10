// Custom roles on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API 3003 or
// ATLAS_API_URL, local demo seller and staff). The shop owner builds a role with the switches
// (« Modifier » turns « Voir » on), gives it to a test member from the team page; the
// administrator builds and removes an Atlas DZ role. Cleans up its test member and roles.
// Phone and computer; axe; no sideways scroll.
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
const sellerCookies = [
  { name: 'atlas_seller_session', value: seller, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'seller', url: SC, sameSite: 'Lax' },
];
const adminCookies = [
  { name: 'atlas_seller_session', value: admin, url: SC, httpOnly: true, sameSite: 'Lax' },
  { name: 'atlas_seller_kind', value: 'staff', url: SC, sameSite: 'Lax' },
  { name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' },
];

// A test member of the demo shop (local data only; removed at the end).
const invited = await call(seller, '/api/v1/seller/team/invite', {
  email: `roles-test-${Date.now().toString(36)}@example.com`,
  locale: 'fr',
});
const memberId = invited.userId;
if (!memberId) throw new Error(`invite failed: ${JSON.stringify(invited)}`);
const made = [];

const browser = await chromium.launch();
try {
  for (const [label, options] of [
    ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, locale: 'fr-FR' }],
    ['computer', { viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }],
  ]) {
    const shopRole = `Préparateur ${label} ${Date.now().toString(36)}`;
    await check(`${label}: the owner builds a role with the switches`, async () => {
      const context = await browser.newContext(options);
      await context.addCookies(sellerCookies);
      const page = await context.newPage();
      await page.goto(`${SC}/team/roles?lang=fr`, { waitUntil: 'load' });
      const form = page.locator('#role-new + p + form, section[aria-labelledby=role-new] form');
      await form.first().waitFor({ timeout: 15000 });
      await clean(page, 'team roles');
      const editor = form.first();
      await editor.locator('input[name=name]').fill(shopRole);
      // « Modifier » on Commandes turns « Voir » on too.
      await editor.getByRole('switch', { name: 'Modifier : Commandes' }).check();
      expect(
        await editor.getByRole('switch', { name: 'Voir : Commandes' }).isChecked(),
        'view not on',
      );
      await editor.getByRole('switch', { name: 'Voir : Offres' }).check();
      await editor.getByRole('button', { name: 'Créer le rôle' }).click();
      const card = page.locator('.role-card', { hasText: shopRole });
      await card.waitFor({ timeout: 15000 });
      await card.locator('.role-chips li.is-edit', { hasText: 'Commandes' }).waitFor();
      await card.locator('.role-chips li', { hasText: 'Offres · Voir' }).waitFor();
      await page.screenshot({ path: `roles-shop-${label}.png`, fullPage: true });
      await context.close();
    });
    await check(`${label}: the owner gives the role from the team page`, async () => {
      const roles = await call(seller, '/api/v1/seller/roles');
      const role = roles.items.find((r) => r.name === shopRole);
      expect(role, 'role missing');
      made.push(role.id);
      const context = await browser.newContext(options);
      await context.addCookies(sellerCookies);
      const page = await context.newPage();
      await page.goto(`${SC}/team?lang=fr`, { waitUntil: 'load' });
      const picker = page.locator(`form.role-assign:has(input[value="${memberId}"])`);
      await picker.waitFor({ timeout: 15000 });
      await clean(page, 'team');
      await picker.locator('select').selectOption(role.id);
      await picker.getByRole('button', { name: 'Appliquer' }).click();
      await page.getByText('Rôle changé').first().waitFor({ timeout: 15000 });
      const team = await call(seller, '/api/v1/seller/team');
      expect(team.items.find((m) => m.userId === memberId)?.roleId === role.id, 'not assigned');
      await page.screenshot({ path: `roles-team-${label}.png`, fullPage: true });
      await context.close();
    });
    const staffRole = `Comptabilité ${label} ${Date.now().toString(36)}`;
    await check(`${label}: the administrator builds and removes an Atlas DZ role`, async () => {
      const context = await browser.newContext(options);
      await context.addCookies(adminCookies);
      const page = await context.newPage();
      await page.goto(`${SC}/admin/staff?lang=fr`, { waitUntil: 'load' });
      await page.getByRole('link', { name: 'Gérer les rôles' }).click();
      await page.waitForURL(/\/admin\/roles/);
      const editor = page.locator('section[aria-labelledby=role-new] form');
      await editor.waitFor({ timeout: 15000 });
      await clean(page, 'admin roles');
      await editor.locator('input[name=name]').fill(staffRole);
      await editor.getByRole('switch', { name: 'Voir : Revenus' }).check();
      await editor.getByRole('switch', { name: 'Voir : Journal d’audit' }).check();
      await editor.getByRole('button', { name: 'Créer le rôle' }).click();
      const card = page.locator('.role-card', { hasText: staffRole });
      await card.waitFor({ timeout: 15000 });
      await page.screenshot({ path: `roles-admin-${label}.png`, fullPage: true });
      await card.locator('summary').click();
      await card.getByRole('button', { name: `Supprimer ${staffRole}` }).click();
      // The role's card leaves the list (its note goes with it).
      await page
        .locator('.role-card', { hasText: staffRole })
        .waitFor({ state: 'detached', timeout: 15000 });
      await context.close();
    });
  }
} finally {
  await browser.close();
  // Clean up: the member (its account is erased), then the shop roles.
  await call(seller, `/api/v1/seller/team/${memberId}/remove`, {});
  for (const id of made) await call(seller, `/api/v1/seller/roles/${id}/remove`, {});
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
