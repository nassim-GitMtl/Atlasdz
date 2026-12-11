// New-product proposals need 1–2 photos (Seller Center, local stack): the form requires a main
// photo and sends it with the proposal; staff cannot approve a proposal without a photo. Test
// proposals are refused at the end (local database only).
//
// Run from a folder where `playwright` is installed: node proposal-photos.mjs <repo> <output dir>
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';
const ROOT = process.argv[2];
const OUT = process.argv[3];
const sharp = createRequire(join(ROOT, 'apps/api/package.json'))('sharp');
const SC = 'http://127.0.0.1:3002';
const API = 'http://127.0.0.1:3003/api/v1';
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name, String(e?.message ?? e).split('\n')[0]]);
  }
};
const expect = (c, m) => {
  if (!c) throw new Error(m);
};
const session = async (account) =>
  (
    await (
      await fetch(`${API}/local/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ account }),
      })
    ).json()
  ).accessToken;
const seller = await session('seller');
const admin = await session('admin');
const photoFile = join(OUT, 'proposal-photo.jpg');
await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#2f6f5e' } })
  .jpeg()
  .toFile(photoFile);
const created = [];
const tag = `Test photo ${Date.now()}`;
const browser = await chromium.launch();
const login = async (account) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto(`${SC}/local-login?lang=fr`);
  await page.locator(`form:has(input[name=account][value=${account}]) button`).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/local-login'), { timeout: 15000 });
  return page;
};
try {
  const page = await login('seller');
  await check('the form requires a main photo and sends it with the proposal', async () => {
    // The guided form: photos, category and name, description, sizes and details, check.
    await page.goto(`${SC}/products/new?lang=fr`, { waitUntil: 'networkidle' });
    expect(
      (await page.locator('#photo1').getAttribute('required')) !== null,
      'photo1 not required',
    );
    await page.locator('#photo1').setInputFiles(photoFile);
    await page.getByRole('button', { name: /Continuer/ }).click();
    await page.locator('#categoryId').selectOption({ index: 1 });
    await page.fill('#titleFr', tag);
    await page.fill('#titleAr', 'منتج تجريبي');
    await page.getByRole('button', { name: /Continuer/ }).click();
    await page.fill(
      '#descriptionFr',
      'Proposition de test avec photo. Dimensions et matière indiquées, livré emballé avec soin, idéal pour la maison.',
    );
    await page.fill(
      '#descriptionAr',
      'اقتراح تجريبي بصورة. المقاسات والمادة مذكورة، يُسلَّم مغلفًا بعناية، مثالي للبيت والهدايا.',
    );
    // Brand and model are required (owner, 2026-12-11).
    await page.fill('#spec_brand', 'Sans marque');
    await page.fill('#spec_model', 'Test');
    await page.getByRole('button', { name: /Continuer/ }).click();
    await page.getByRole('button', { name: /Continuer/ }).click();
    await page.screenshot({ path: join(OUT, 'proposal-form.png'), fullPage: true });
    await page.getByRole('button', { name: 'Envoyer pour validation' }).click();
    await page.waitForURL(/\/products\?.*submitted=1/, { timeout: 20000 });
    const mine = (
      await (
        await fetch(`${API}/seller/products`, { headers: { authorization: `Bearer ${seller}` } })
      ).json()
    ).items.find((i) => i.title.fr === tag);
    expect(mine, 'proposal not found');
    created.push(mine);
    expect(mine.proposalPhotos?.length === 1, `photos ${mine.proposalPhotos?.length}`);
  });
  // A proposal sent without photo (older proposals, or a failed upload).
  const bare = await (
    await fetch(`${API}/seller/products`, {
      method: 'POST',
      headers: { authorization: `Bearer ${seller}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        categoryId: created[0]?.category.id,
        title: { fr: `${tag} sans photo`, ar: 'بلا صورة' },
        description: { fr: 'Sans photo.', ar: 'بلا صورة.' },
      }),
    })
  ).json();
  if (bare.id) created.push(bare);
  await check('the seller sees that a proposal without photo cannot be approved', async () => {
    await page.goto(`${SC}/products?lang=fr`);
    await page
      .getByText(/Aucune photo : l’équipe ne peut pas valider/)
      .first()
      .waitFor({ timeout: 10000 });
  });
  await page.close();
  const staff = await login('admin');
  await check('staff: Approve is off without a photo, on with one', async () => {
    await staff.goto(`${SC}/moderation/products?lang=fr`);
    const item = (title) =>
      staff.locator('article, li, section.card, .card').filter({ hasText: title }).last();
    const approveOf = (title) =>
      item(title).locator('form:has(input[name=decision][value=APPROVED]) button');
    await approveOf(`${tag} sans photo`).waitFor({ timeout: 10000 });
    expect(await approveOf(`${tag} sans photo`).isDisabled(), 'approve enabled without photo');
    const withPhoto = staff
      .locator('article, li, section.card, .card')
      .filter({ hasText: tag })
      .filter({ hasNotText: 'sans photo' })
      .last();
    expect(
      !(await withPhoto
        .locator('form:has(input[name=decision][value=APPROVED]) button')
        .isDisabled()),
      'approve disabled with photo',
    );
    await item(`${tag} sans photo`).screenshot({ path: join(OUT, 'proposal-staff.png') });
  });
  await check('the API refuses approving without a photo', async () => {
    const r = await fetch(`${API}/admin/products/${bare.id}/review`, {
      method: 'POST',
      headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVED', expectedVersion: bare.rowVersion }),
    });
    const body = await r.json();
    expect(r.status === 422 && body.code === 'PRODUCT_PHOTO_REQUIRED', `${r.status} ${body.code}`);
  });
  await staff.close();
} finally {
  for (const p of created)
    await fetch(`${API}/admin/products/${p.id}/review`, {
      method: 'POST',
      headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        decision: 'REJECTED',
        expectedVersion: p.rowVersion,
        reason: 'Proposition de test (photos), refusée automatiquement.',
      }),
    });
  await browser.close();
}
for (const [s, n, d] of results) console.log(`${s} ${n}${d ? ` — ${d}` : ''}`);
const failed = results.filter(([s]) => s === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
