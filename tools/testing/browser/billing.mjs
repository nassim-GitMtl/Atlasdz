// Revenue pages in Seller Center on the local stack (Seller Center 3002 or ATLAS_SELLER_URL, API
// 3003, local demo seller, signed in with an API session cookie): "Abonnement et factures"
// switches to Pro and back; "Mettre en avant" asks for a promotion (free with Pro), lists it as
// waiting and cancels it. Ends on the Free plan with nothing waiting.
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
const seller = (
  await (
    await fetch(`${API}/api/v1/local/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: 'seller' }),
    })
  ).json()
).accessToken;
const call = async (path, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${seller}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
};
const audit = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow <= 0, `${label}: overflow ${overflow}px`);
};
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

    await check(`${label}: plan and month, then Pro`, async () => {
      await page.goto(`${SC}/billing?lang=fr`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Abonnement et factures' }).waitFor();
      await page.getByText('Total du mois').waitFor();
      await audit(page, '/billing');
      await page.getByRole('button', { name: 'Passer à Pro' }).click();
      await page.getByRole('button', { name: 'Revenir au Gratuit' }).waitFor({ timeout: 15000 });
      expect((await call('/api/v1/seller/billing')).plan === 'PRO', 'plan not saved');
    });

    await check(`${label}: a promotion is requested (free with Pro), then cancelled`, async () => {
      await page.goto(`${SC}/promote?lang=fr`, { waitUntil: 'networkidle' });
      await page.getByText('(offerte avec Pro)').waitFor();
      await audit(page, '/promote');
      await page.getByRole('button', { name: 'Lancer la mise en avant' }).click();
      await page.getByText('À valider').first().waitFor({ timeout: 15000 });
      const waiting = (await call('/api/v1/seller/billing')).promotions.find(
        (p) => p.status === 'REQUESTED',
      );
      expect(waiting?.priceMinor === 0, `price ${waiting?.priceMinor}`);
      await page.getByRole('button', { name: 'Annuler' }).first().click();
      await page.waitForTimeout(1500);
      expect(
        !(await call('/api/v1/seller/billing')).promotions.some((p) => p.status === 'REQUESTED'),
        'still waiting',
      );
    });

    await check(`${label}: back to Free`, async () => {
      await page.goto(`${SC}/billing?lang=fr`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Revenir au Gratuit' }).click();
      await page.getByRole('button', { name: 'Passer à Pro' }).waitFor({ timeout: 15000 });
    });
    await context.close();
  }
} finally {
  await call('/api/v1/seller/billing/plan', { plan: 'FREE' }).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
