// Delivery pages on phones (owner, 2026-12-10) on the local stack (Seller Center 3002 or
// ATLAS_SELLER_URL, API 3003; local demo seller and staff): the shop's Livraison page (closed,
// then couriers and one commune opened) and the Atlas DZ delivery and price pages, at 390 px:
// no sideways scroll, no accessibility findings. Screenshots for a look.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const SC = process.env.ATLAS_SELLER_URL ?? 'http://127.0.0.1:3002';
const API = process.env.ATLAS_API_URL ?? 'http://127.0.0.1:3003';
let failed = 0;
const tok = async (a) =>
  (
    await (
      await fetch(`${API}/api/v1/local/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ account: a }),
      })
    ).json()
  ).accessToken;
const seller = await tok('seller'),
  admin = await tok('admin');
const b = await chromium.launch();
for (const [, token, kind, paths] of [
  ['seller', seller, 'seller', ['/delivery']],
  ['admin', admin, 'staff', ['/admin/delivery', '/admin/delivery/prices']],
]) {
  const c = await b.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    locale: 'fr-FR',
  });
  const cookies = [
    { name: 'atlas_seller_session', value: token, url: SC, httpOnly: true, sameSite: 'Lax' },
    { name: 'atlas_seller_kind', value: kind, url: SC, sameSite: 'Lax' },
  ];
  if (kind === 'staff')
    cookies.push({ name: 'atlas_seller_admin', value: '1', url: SC, sameSite: 'Lax' });
  await c.addCookies(cookies);
  const p = await c.newPage();
  for (const path of paths) {
    await p.goto(`${SC}${path}?lang=fr`, { waitUntil: 'load' });
    await p.waitForTimeout(1500);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const wide = await p.evaluate(() =>
      [...document.querySelectorAll('main *')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed';
        })
        .slice(0, 6)
        .map(
          (el) =>
            `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${Math.round(el.getBoundingClientRect().right)}`,
        ),
    );
    const small = await p.evaluate(
      () =>
        [...document.querySelectorAll('main button, main a, main input, main select')].filter(
          (el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.height < 36;
          },
        ).length,
    );
    const scan = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const ok = overflow <= 0 && scan.violations.length === 0;
    if (!ok) failed += 1;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} ${path}: overflow ${overflow}, axe ${scan.violations.map((v) => v.id).join(',') || 'none'}, controls under 36 px ${small}`,
    );
    if (wide.length) console.log('  wider than the screen:', wide.join(' | '));
    await p.screenshot({ path: `delivery-probe${path.replace(/\//g, '-')}.png`, fullPage: true });
    if (path === '/delivery') {
      await p.locator('summary', { hasText: 'Transporteurs' }).first().click();
      await p.locator('.coverage-row button').first().click();
      await p.waitForTimeout(800);
      const o2 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const s2 = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
      const ok2 = o2 <= 0 && s2.violations.length === 0;
      if (!ok2) failed += 1;
      console.log(
        `${ok2 ? 'PASS' : 'FAIL'} /delivery opened: overflow ${o2}, axe ${s2.violations.map((v) => v.id).join(',') || 'none'}`,
      );
      await p.screenshot({ path: 'delivery-probe-opened.png', fullPage: true });
    }
  }
  await c.close();
}
await b.close();
process.exit(failed ? 1 : 0);
