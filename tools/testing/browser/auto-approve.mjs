// Automatic approval and the guided product form on the local stack (Seller Center 3002 or
// ATLAS_SELLER_URL, API 3003, local demo seller and staff, signed in with API session cookies).
// Staff turn automatic approval on for everyone (what was waiting goes live), the seller proposes
// a product in five steps and it is approved at once; per-seller switch; everything is switched
// off again at the end. Note: turning it on approves the local demo data that was waiting.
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
const settings = () => call(admin, '/api/v1/admin/moderation-settings');
const audit = async (page, label) => {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    scan.violations.length === 0,
    `${label}: ${scan.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; ')}`,
  );
};
const page = async (token, kind, viewport = { width: 1280, height: 900 }) => {
  const context = await browser.newContext({ viewport, locale: 'fr-FR' });
  await context.addCookies([
    { name: 'atlas_seller_session', value: token, url: SC, httpOnly: true, sameSite: 'Lax' },
    { name: 'atlas_seller_kind', value: kind, url: SC, sameSite: 'Lax' },
  ]);
  return context.newPage();
};
const sellerId = (await call(seller, '/api/v1/seller/offers')).items[0]?.sellerId;
const browser = await chromium.launch();
const tag = Date.now().toString(36);
try {
  await call(admin, '/api/v1/admin/moderation-settings', { autoApprove: false });
  await call(admin, `/api/v1/admin/moderation-settings/sellers/${sellerId}`, {
    autoApprove: false,
  });

  await check('staff turn automatic approval on; waiting offers go live', async () => {
    const st = await page(admin, 'staff');
    await st.goto(`${SC}/moderation?lang=fr`, { waitUntil: 'networkidle' });
    const form = st.locator('form.auto-approve');
    await form.getByText('Désactivée').waitFor({ timeout: 15000 });
    await audit(st, '/moderation');
    await form.getByRole('button', { name: 'Activer' }).click();
    await form.getByText(/Mis en ligne : \d+ offre/).waitFor({ timeout: 30000 });
    expect((await settings()).autoApprove === true, 'switch not saved');
    const waiting = (await call(admin, '/api/v1/admin/offers?status=PENDING_REVIEW')).items;
    expect(
      waiting.every((offer) => offer.sellerId !== sellerId),
      `${waiting.length} still waiting`,
    );
  });

  await check('seller proposes a product in five steps; it is approved at once', async () => {
    const sp = await page(seller, 'seller', { width: 390, height: 844 });
    const shot = await (await browser.newContext()).newPage();
    await shot.setContent(
      '<div style="width:400px;height:400px;background:linear-gradient(135deg,#c8f03c,#2957f5)"></div>',
    );
    const png = await shot.screenshot({ clip: { x: 0, y: 0, width: 400, height: 400 } });
    await sp.goto(`${SC}/products/new?lang=fr`, { waitUntil: 'networkidle' });
    await sp
      .locator('#photo1')
      .setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png });
    await sp.locator('.wizard-preview__photo img').waitFor();
    await sp.getByRole('button', { name: /Continuer/ }).click();
    // A missing name keeps the seller on the step.
    await sp.getByRole('button', { name: /Continuer/ }).click();
    expect(await sp.locator('#titleFr').isVisible(), 'left the step without a name');
    await sp.locator('#categoryId').selectOption({ index: 1 });
    await sp.fill('#titleFr', `Panier tressé ${tag}`);
    await sp.fill('#titleAr', `سلة مضفورة ${tag}`);
    await sp.locator('.wizard-preview', { hasText: `Panier tressé ${tag}` }).waitFor();
    await sp.getByRole('button', { name: /Continuer/ }).click();
    await sp.fill(
      '#descriptionFr',
      'Panier en osier tressé à la main. Dimensions et matière indiquées, livré emballé avec soin, idéal pour la maison.',
    );
    await sp.fill(
      '#descriptionAr',
      'سلة من الخيزران مضفورة يدويًا. المقاسات والمادة مذكورة، يُسلَّم مغلفًا بعناية، مثالي للبيت والهدايا.',
    );
    // Brand and model are required (owner, 2026-12-11).
    await sp.fill('#spec_brand', 'Sans marque');
    await sp.fill('#spec_model', 'Test');
    await sp.getByRole('button', { name: /Continuer/ }).click();
    await sp.locator('#variantKind').selectOption('size');
    await sp.fill('#variantLabels', 'S, M');
    await sp.getByRole('button', { name: /Continuer/ }).click();
    await sp.getByRole('heading', { name: 'Vérifier et envoyer' }).waitFor();
    await audit(sp, '/products/new (check step)');
    await sp.getByRole('button', { name: 'Envoyer pour validation' }).click();
    await sp.waitForURL(/approved=1/, { timeout: 30000 });
    const mine = (await call(seller, '/api/v1/seller/products')).items.find(
      (item) => item.title.fr === `Panier tressé ${tag}`,
    );
    expect(mine?.status === 'APPROVED' && mine.productId, `status ${mine?.status}`);
    await sp
      .locator('.product-card', { hasText: `Panier tressé ${tag}` })
      .getByRole('link', {
        name: 'Mettre en vente',
      })
      .waitFor();
    await audit(sp, '/products');
  });

  // The vendor page (and its switch) needs administrator rights the local staff lacks: the
  // per-seller switch is checked through the API here.
  await check('per-seller switch: on for this seller while off for everyone', async () => {
    await call(admin, '/api/v1/admin/moderation-settings', { autoApprove: false });
    const on = await call(admin, `/api/v1/admin/moderation-settings/sellers/${sellerId}`, {
      autoApprove: true,
    });
    expect(on.autoApprove === false && on.sellerIds.includes(sellerId), JSON.stringify(on));
    const off = await call(admin, `/api/v1/admin/moderation-settings/sellers/${sellerId}`, {
      autoApprove: false,
    });
    expect(!off.sellerIds.includes(sellerId), 'seller still switched on');
    const denied = await fetch(`${API}/api/v1/admin/moderation-settings`, {
      method: 'POST',
      headers: { authorization: `Bearer ${seller}`, 'content-type': 'application/json' },
      body: JSON.stringify({ autoApprove: true }),
    });
    expect(denied.status === 403, `seller got ${denied.status}`);
  });
} finally {
  await call(admin, '/api/v1/admin/moderation-settings', { autoApprove: false }).catch(() => {});
  await browser.close();
}
for (const [status, name, detail] of results)
  console.log(`${status} ${name}${detail ? ` — ${detail}` : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
