// Photos on a product proposal, local stack (Seller Center 3002, API 3003): the demo seller
// proposes a product, adds a photo from its card in Seller Center, sees it as the main photo,
// removes it; the demo admin sees the proposal's photos while reviewing. The test proposal is
// refused at the end so the moderation queue stays clean. Synthetic data.
import { chromium } from 'playwright';

const SC = 'http://127.0.0.1:3002';
const API = 'http://127.0.0.1:3003';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name, String(error?.message ?? error).split('\n')[0]]);
  }
};
const call = async (path, token, body) => {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${path} → ${response.status}`);
  return response.json();
};
const session = async (account) =>
  (await call('/api/v1/local/session', null, { account })).accessToken;
const seller = await session('seller');
const admin = await session('admin');
const category = (await call('/api/v1/seller/products/categories', seller)).items[0];
const proposal = await call('/api/v1/seller/products', seller, {
  requestId: crypto.randomUUID(),
  categoryId: category.id,
  title: { fr: 'Proposition photo (test)', ar: 'اقتراح بصورة (اختبار)' },
  description: { fr: 'Proposition de test.', ar: 'اقتراح تجريبي.' },
});
const login = async (page, account) => {
  await page.goto(`${SC}/local-login`);
  await page
    .locator(`form:has(input[value=${account}]) button[type=submit], button[value=${account}]`)
    .first()
    .click();
  // Wait for the signed-in redirect rather than a fixed delay.
  await page.waitForURL((url) => !url.pathname.startsWith('/local-login'), { timeout: 15000 });
};
const browser = await chromium.launch();
try {
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await login(page, 'seller');
  const card = page.locator('article', { has: page.locator(`#proposal-${proposal.id}`) });
  await check('seller adds a photo to the proposal and sees it as the main photo', async () => {
    await page.goto(`${SC}/products?lang=fr`);
    await page.setInputFiles(`#proposal-${proposal.id}`, {
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await card.getByRole('button', { name: 'Ajouter la photo' }).click();
    await card.getByText('Photo publiée.').waitFor({ timeout: 15000 });
    await page.reload();
    await card.getByText('Photo principale', { exact: true }).waitFor({ timeout: 10000 });
    const listed = (await call('/api/v1/seller/products', seller)).items.find(
      (item) => item.id === proposal.id,
    );
    if (listed?.proposalPhotos?.length !== 1) throw new Error('photo not on the proposal');
  });
  await check('admin sees the proposal photo while reviewing', async () => {
    const staff = await (
      await browser.newContext({ viewport: { width: 1280, height: 900 } })
    ).newPage();
    await login(staff, 'admin');
    await staff.goto(`${SC}/moderation/products?lang=fr`);
    const reviewCard = staff.locator('article', { hasText: 'Proposition photo (test)' }).first();
    await reviewCard.getByText('Photos de la proposition').waitFor({ timeout: 10000 });
    if ((await reviewCard.locator('img[src^="/media/"]').count()) !== 1)
      throw new Error('photo not shown to staff');
    if ((await reviewCard.getByRole('button', { name: 'Retirer' }).count()) !== 0)
      throw new Error('staff view should be read-only');
  });
  await check('seller removes the photo', async () => {
    await page.goto(`${SC}/products?lang=fr`);
    await card.getByRole('button', { name: 'Retirer' }).click();
    // The page re-renders without the photo once it is removed.
    for (let i = 0; i < 20 && (await card.locator('img[src^="/media/"]').count()) > 0; i += 1)
      await page.waitForTimeout(500);
    const listed = (await call('/api/v1/seller/products', seller)).items.find(
      (item) => item.id === proposal.id,
    );
    if (listed?.proposalPhotos) throw new Error('photo still on the proposal');
  });
} finally {
  await browser.close();
  // Keep the local moderation queue clean: the test proposal is refused.
  await call(`/api/v1/admin/products/${proposal.id}/review`, admin, {
    decision: 'REJECTED',
    expectedVersion: proposal.rowVersion,
    reason: 'Proposition de test automatique.',
  }).catch(() => {});
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
