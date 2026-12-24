// Whole marketplace lifecycle against a deployed stack (release images, real identity, live
// cash-on-delivery switch on, SMTP to Mailpit). No local/demo shortcuts: every account is new.
//
//   SHOP=https://shop.localhost SELLER=https://vendeur.localhost MAIL_API=http://127.0.0.1:8025/api/v1 \
//   ATLAS_CMD=/path/to/atlas.sh node deployed-journey.mjs
//
// ATLAS_CMD wraps `docker compose ... ` for the stack (used once to create the staff account, as
// in infra/release/vps/README.md). Stops at the first failing step: later steps depend on it.
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const SHOP = process.env.SHOP ?? 'https://shop.localhost';
const SELLER = process.env.SELLER ?? 'https://vendeur.localhost';
const MAIL = process.env.MAIL_API ?? 'http://127.0.0.1:8025/api/v1';
const SHOTS = process.env.SHOTS ?? new URL('../shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const tag = Math.random().toString(16).slice(2, 8);
// Its own number each run: three refused parcels on one phone block cash on delivery.
const phone = `0555${String(parseInt(tag, 16) % 1_000_000).padStart(6, '0')}`;
// A seller discount code unique to this run (letters and digits only).
const coupon = `JOUR${tag.toUpperCase()}`;
const password = `Journey ${tag} horse battery`;
const store = `Atelier ${tag}`;
const product = { fr: `Tapis berbère ${tag}`, ar: `زربية أمازيغية ${tag}` };
/** The size bought (the product is proposed in two sizes). */
const size = '120 × 180 cm';
/** One offer per size: the lists name both. */
const sold = `${product.fr} — ${size}`;
const productEn = `Berber rug ${tag}`;
const buyerEmail = `client-${tag}@example.dz`;

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32Decode = (text) => {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of text.replace(/\s+/g, '').toUpperCase()) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
};
const totp = (secret, offset = 0) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const d = createHmac('sha1', secret).update(counter).digest();
  const o = d[d.length - 1] & 15;
  return String((d.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
};

/** First link in the newest email to `to` whose URL contains `part`. */
async function mailLink(to, part, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const list = await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:${to}`)}`).then((r) =>
      r.json(),
    );
    for (const message of list.messages ?? []) {
      const full = await fetch(`${MAIL}/message/${message.ID}`).then((r) => r.json());
      const link = (`${full.Text}\n${full.HTML}`.match(/https?:\/\/[^\s"'<>]+/g) ?? []).find((u) =>
        u.includes(part),
      );
      if (link) return link.replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`no email to ${to} with a link containing ${part}`);
}
async function mailSubjects(to) {
  const list = await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:${to}`)}`).then((r) =>
    r.json(),
  );
  return (list.messages ?? []).map((m) => m.Subject);
}

const browser = await chromium.launch();
const context = (width = 1280) =>
  browser.newContext({
    viewport: { width, height: 900 },
    locale: 'fr-FR',
    ignoreHTTPSErrors: true,
    // The shop refuses headless browsers (its scraper filter): announce a regular one.
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  });
const results = [];
let failed = false;
async function step(name, page, fn) {
  if (failed) return results.push(['SKIP', name]);
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    failed = true;
    results.push([
      'FAIL',
      name,
      String(error.message ?? error)
        .split('\n')
        .filter(Boolean)
        .slice(0, 8)
        .join(' / ')
        .slice(0, 900),
    ]);
    // Every open page (seller, staff, buyer): the cause is often on another one.
    for (const [n, open] of browser
      .contexts()
      .flatMap((one) => one.pages())
      .entries())
      await open.screenshot({ path: `${SHOTS}page-${n}.png`, fullPage: true }).catch(() => {});
    for (const line of trouble) console.log('TROUBLE |', line.slice(0, 900));
    await page?.screenshot({ path: `${SHOTS}journey-fail.png`, fullPage: true }).catch(() => {});
  }
}
const submit = (page, scope = 'main form') =>
  page.locator(`${scope} button:not([type=button])`).last().click();

// --- Seller signs up, confirms the email, enrolls an authenticator ---
const sp = await (await context()).newPage();
// What broke, when a page shows its error screen instead.
const trouble = [];
sp.on('pageerror', (error) => trouble.push(`${sp.url()} ${error.stack ?? error.message}`));
sp.on('response', (response) => {
  if (response.status() >= 500) trouble.push(`${response.status()} ${response.url()}`);
});
/** Set by the sign-up: whether this stack asks for the legal identity (law 18-05). */
let legalAsked = false;
let sellerSecret;
let sellerCode;
const sellerEmail = `vendeur-${tag}@example.dz`;
await step('seller registers', sp, async () => {
  await sp.goto(`${SELLER}/register`);
  await sp.fill('#reg-store', store);
  await sp.fill('#reg-email', sellerEmail);
  await sp.fill('#reg-password', password);
  await sp.fill('#reg-phone', '0550123456');
  // Law 18-05 legal identity: asked only when the switch is on (ATLAS_SELLER_LEGAL_REQUIRED).
  legalAsked = (await sp.locator('#reg-legal-name').count()) > 0;
  if (legalAsked) {
    await sp.fill('#reg-legal-name', `Atelier ${tag}`);
    await sp.selectOption('#reg-register-kind', 'ARTISAN');
    await sp.fill('#reg-register-number', '05/AR-0042');
    await sp.fill('#reg-tax-id', '197805010012345');
    await sp.fill('#reg-address', '12 rue des Aurès, Batna');
    await sp.fill('#reg-contact-email', `atelier-${tag}@example.dz`);
  }
  await submit(sp, 'form.auth-form');
  await sp.waitForURL(/registered=1/, { timeout: 20000 });
});
await step('seller confirms the email link', sp, async () => {
  await sp.goto(await mailLink(sellerEmail, 'verify'));
  await sp
    .locator('main')
    .getByText(/confirm|vérifi/i)
    .first()
    .waitFor({ timeout: 15000 });
});
await step('seller signs in and enrolls the authenticator', sp, async () => {
  await sp.goto(`${SELLER}/login`);
  await sp.fill('#login-email', sellerEmail);
  await sp.fill('#login-password', password);
  await submit(sp, 'form.auth-form');
  const key = sp.locator('.enroll-key');
  await key.waitFor({ timeout: 15000 });
  sellerSecret = base32Decode(await key.innerText());
  sellerCode = totp(sellerSecret);
  await sp.fill('#login-code', sellerCode);
  await submit(sp, 'form.auth-form');
  await sp.waitForURL(/\/account/, { timeout: 15000 });
});

// --- Staff (created with the server command) approves the seller ---
const staffEmail = `staff-${tag}@example.dz`;
const st = await (await context()).newPage();
let staffSecret;
await step('staff account created on the server and signs in with MFA', st, async () => {
  execFileSync(
    process.env.ATLAS_CMD,
    ['run', '--rm', '-T', 'api', 'node', 'start-release.mjs', 'create-staff', staffEmail],
    {
      input: password,
      stdio: ['pipe', 'ignore', 'pipe'],
    },
  );
  await st.goto(`${SELLER}/login`);
  await st.fill('#login-email', staffEmail);
  await st.fill('#login-password', password);
  await submit(st, 'form.auth-form');
  const key = st.locator('.enroll-key');
  await key.waitFor({ timeout: 15000 });
  staffSecret = base32Decode(await key.innerText());
  await st.fill('#login-code', totp(staffSecret));
  await submit(st, 'form.auth-form');
  await st.waitForURL(/moderation/, { timeout: 15000 });
});
await step('seller describes the shop', sp, async () => {
  // The short sign-up (2026-12-11) leaves the presentation for later; approval needs it.
  await sp.goto(`${SELLER}/shop?lang=fr`);
  const form = sp.locator('form:has([name=descriptionFr])');
  await form
    .locator('[name=descriptionFr]')
    .fill('Tapis tissés à la main dans les Aurès — produits choisis, emballés avec soin.');
  await form
    .locator('[name=descriptionAr]')
    .fill('زرابي منسوجة يدويا في الأوراس — منتجات مختارة بعناية ومغلفة جيدًا للتوصيل إلى بيتك.');
  await form.locator('button[type=submit]').last().click();
  await sp.waitForLoadState('networkidle');
  await sp.waitForTimeout(1500);
});
await step('staff approves the seller', st, async () => {
  await st.goto(`${SELLER}/moderation/sellers`);
  await st.locator('.queue-list a', { hasText: store }).click();
  await st.waitForURL(/[?&]id=/, { timeout: 15000 });
  const request = st.locator('article', { hasText: store });
  // Staff confirm they saw the register extract and the NIF document (switch on only).
  if ((await request.locator('input[name=checkRegister]').count()) > 0) {
    await request.locator('input[name=checkRegister]').check();
    await request.locator('input[name=checkTaxId]').check();
  }
  await request.locator('button[value=APPROVE]').click();
  await st.waitForURL(/reviewed=1/, { timeout: 15000 });
});

// --- Seller proposes a product; staff approves it; seller adds the photo ---
await step('seller proposes a product', sp, async () => {
  // One or two photos are required with a proposal (staff see them before approving).
  const shot = await (await context(400)).newPage();
  await shot.setContent(
    '<div style="width:400px;height:400px;background:linear-gradient(135deg,#c8f03c,#2957f5)"></div>',
  );
  const png = await shot.screenshot({ clip: { x: 0, y: 0, width: 400, height: 400 } });
  // One page (2026-12): photos, names, description, price and stock per size, then save.
  await sp.goto(`${SELLER}/products/new?lang=fr&new=1`, { waitUntil: 'networkidle' });
  for (const name of ['photo1', 'photo2'])
    await sp
      .locator(`#${name}`)
      .setInputFiles({ name: `${name}.png`, mimeType: 'image/png', buffer: png });
  const texts = {
    Fr: [
      product.fr,
      'Tapis en laine, 120 × 180 cm, motifs traditionnels. Dimensions et matière indiquées, livré emballé avec soin, idéal pour la maison.',
    ],
    Ar: [
      product.ar,
      'زربية من الصوف، 120 × 180 سم، بزخارف تقليدية. المقاسات والمادة مذكورة، يُسلَّم مغلفًا بعناية، مثالي للبيت والهدايا.',
    ],
    En: [productEn, null],
  };
  const tabs = sp.locator('.lang-tabs').first().getByRole('tab');
  for (const [index, code] of ['Fr', 'Ar', 'En'].entries()) {
    await tabs.nth(index).click();
    await sp.fill(`#title${code}`, texts[code][0]);
    if (texts[code][1]) await sp.fill(`#description${code}`, texts[code][1]);
  }
  await sp.selectOption('#categoryId', { index: 1 });
  await sp.fill('#price', '15500');
  await sp.fill('#quantity', '4');
  await sp.fill('#handlingDays', '2');
  // Two sizes: buyers choose one, each size is an offer of its own; a seller-stated detail.
  await sp
    .locator('.variant-start')
    .getByRole('button', { name: /Taille/ })
    .click();
  for (const value of [size, '160 × 230 cm']) {
    await sp.fill('#variant-custom-0', value);
    await sp.locator('.variant-custom').getByRole('button', { name: 'Ajouter' }).click();
  }
  for (const index of [0, 1]) {
    await sp.fill(`#option-price-${index}`, '15500');
    await sp.fill(`#option-quantity-${index}`, index === 0 ? '4' : '0');
  }
  await sp
    .locator('details:not([open]) summary', { hasText: 'Plus de détails' })
    .click({ timeout: 3000 })
    .catch(() => {});
  await sp.fill('#spec_material', 'Laine');
  await sp.getByRole('button', { name: 'Enregistrer le produit' }).click();
  await sp.waitForURL((url) => !url.pathname.endsWith('/new'), { timeout: 30000 });
  await sp.getByText(product.fr).first().waitFor({ timeout: 15000 });
});
await step('staff approves the product', st, async () => {
  await st.goto(`${SELLER}/moderation/products`);
  await st
    .locator('article', { hasText: product.fr })
    .first()
    .getByRole('link', { name: 'Ouvrir et examiner' })
    .click();
  const form = st.locator('form:has(input[name=decision])');
  await form.locator('input[name=decision][value=APPROVED]').check();
  await form.locator('input[type=checkbox]').last().check();
  await form.getByRole('button', { name: 'Enregistrer la décision' }).click();
  await st.waitForLoadState('networkidle');
  await st.waitForTimeout(2500);
  await st.goto(`${SELLER}/moderation/products`);
  if (await st.locator('article', { hasText: product.fr }).count())
    throw new Error('still waiting after the approval');
});
await step(
  'staff refuses the offer with a reason; seller is emailed and resubmits',
  st,
  async () => {
    await st.goto(`${SELLER}/moderation`);
    const row = st.locator('tr', { hasText: sold });
    await row.locator('summary').click();
    await row
      .locator('textarea[name=reason]')
      .fill('Merci de préciser la taille exacte dans le titre.');
    await row.locator('.refuse-form button').click();
    await st.waitForURL(/rejected=1/, { timeout: 15000 });
    const end = Date.now() + 30000;
    while (
      Date.now() < end &&
      !(await mailSubjects(sellerEmail)).some((x) => /non validée/.test(x))
    )
      await new Promise((r) => setTimeout(r, 1000));
    if (!(await mailSubjects(sellerEmail)).some((x) => /non validée/.test(x)))
      throw new Error('no refusal email');
    await sp.goto(`${SELLER}/offers`);
    await sp.getByText('Merci de préciser la taille').first().waitFor({ timeout: 15000 });
    await sp.locator('.offer-row', { hasText: sold }).getByRole('link').first().click();
    await sp.locator('form:has(#price) button:not([type=button])').last().click();
    await sp.waitForTimeout(2000);
  },
);
await step('staff approves the offer', st, async () => {
  await st.goto(`${SELLER}/moderation`);
  await st.locator('tr', { hasText: sold }).locator('button:not([type=button])').first().click();
  await st.waitForURL(/approved=1/, { timeout: 15000 });
});
await step(
  'seller runs a promotion; staff see the vendor account and can pause the offer',
  sp,
  async () => {
    await sp.goto(`${SELLER}/offers`);
    await sp.locator('.offer-row', { hasText: sold }).getByRole('link').first().click();
    // −10 % for a week, in three taps.
    const promo = sp.locator('form', { hasText: 'Lancer la promotion' });
    await promo.getByRole('button', { name: /10\s*%/ }).click();
    await promo.getByRole('button', { name: /1 semaine|7 jours/ }).click();
    await promo.getByRole('button', { name: 'Lancer la promotion' }).click();
    await sp.waitForTimeout(2500);
    await st.goto(`${SELLER}/admin/sellers?q=${encodeURIComponent(store)}`);
    await st.locator('tr', { hasText: store }).locator('a.row-open').click();
    await st.waitForURL(/\/admin\/sellers\/[0-9a-f-]{36}/, { timeout: 15000 });
    await st.goto(`${st.url().split('?')[0]}?lang=fr&tab=products`);
    const row = st.locator('tr', { hasText: sold });
    const unfold = () => row.locator('.admin-edit').evaluate((el) => (el.open = true));
    await row.getByText('Promo').waitFor({ timeout: 15000 });
    await unfold();
    await row.locator('form:has(input[value=suspend-offer]) button').click();
    await row
      .locator('form:has(input[value=restore-offer])')
      .waitFor({ state: 'attached', timeout: 15000 });
    await unfold();
    await row.locator('form:has(input[value=restore-offer]) button').click();
    await row
      .locator('form:has(input[value=suspend-offer])')
      .waitFor({ state: 'attached', timeout: 15000 });
  },
);
await step('seller sets a delivery rate for Alger', sp, async () => {
  await sp.goto(`${SELLER}/delivery`);
  const wilaya = sp.locator('#delivery-wilaya');
  const option = await wilaya
    .locator('option', { hasText: /^\s*16\b/ })
    .first()
    .getAttribute('value');
  await sp.goto(`${SELLER}/delivery?lang=fr&wilaya=${encodeURIComponent(option)}`);
  await sp.locator('.base-rate-panel summary').click();
  const form = sp.locator('.base-rate-panel form');
  await form.locator('input[name=enabled]').check();
  await form.locator('input[name=fee]').fill('600');
  await form.locator('select[name=collector]').selectOption('SELLER');
  await form.locator('input[name=confirm]').check();
  await form.locator('button:not([type=button])').click();
  // Saved: the communes of Alger now show active coverage from the wilaya rate.
  await sp
    .getByText(/Couverture active/)
    .first()
    .waitFor({ timeout: 15000 });
});

await step('seller creates a 10 % discount code', sp, async () => {
  await sp.goto(`${SELLER}/coupons?lang=fr`);
  await sp.locator('input[name=mode]').nth(1).check();
  await sp.fill('#coupon-code', coupon);
  await sp.fill('#coupon-percent', '10');
  await sp.getByRole('button', { name: 'Créer le code' }).click();
  await sp.getByText(coupon, { exact: true }).waitFor({ timeout: 15000 });
});

// --- A guest buys with cash on delivery ---
const bp = await (await context(390)).newPage();
// « Où livrer vos commandes ? » greets a first visit; this buyer answers « Plus tard ».
await bp.addLocatorHandler(
  bp.locator('.commune-sheet').getByRole('button', { name: 'Plus tard' }),
  (later) => later.click(),
);
let orderUrl;
let sellerOrderId;
await step('the store page opens from the product (legal information when asked)', bp, async () => {
  await bp.goto(`${SHOP}/search?query=${encodeURIComponent(product.fr)}`);
  await bp.getByRole('link', { name: product.fr }).first().click();
  await bp.getByRole('link', { name: 'Voir la boutique' }).first().click();
  await bp.getByText(store).first().waitFor({ timeout: 15000 });
  if (!legalAsked) return;
  await bp.getByText('Informations légales du vendeur').click({ timeout: 15000 });
  await bp.getByText('05/AR-0042').waitFor({ timeout: 15000 });
  await bp.getByText('197805010012345').waitFor();
});
await step('guest finds the product and adds it to the cart', bp, async () => {
  await bp.goto(`${SHOP}/search?query=${encodeURIComponent(product.fr)}`);
  // The promotion shows on the product card with the real regular price.
  await bp
    .locator('.product-card', { hasText: product.fr })
    .getByText(/^−10\s%$/)
    .first()
    .waitFor({ timeout: 15000 });
  await bp.getByRole('link', { name: product.fr }).first().click();
  // Gallery thumbnails and the reviewed characteristics; the English title in English.
  await bp
    .getByRole('group', { name: 'Photos du produit' })
    .getByRole('button')
    .nth(1)
    .waitFor({ timeout: 15000 });
  await bp.locator('.product-specs-table').getByText('Laine').waitFor();
  const english = await bp.context().newPage();
  await english.goto(`${bp.url().split('?')[0]}?lang=en`);
  await english.getByRole('heading', { level: 1, name: productEn }).waitFor({ timeout: 15000 });
  await english.close();
  // Delivery estimate to the shopper's commune, from the product page.
  await bp.locator('.delivery-estimate__open').click();
  const wilayaValue = await bp
    .locator('.delivery-estimate select')
    .first()
    .locator('option', { hasText: /^\s*16\b/ })
    .first()
    .getAttribute('value');
  await bp.locator('.delivery-estimate select').first().selectOption(wilayaValue);
  await bp.locator('.delivery-estimate select').nth(1).selectOption({ index: 1 });
  await bp
    .locator('.delivery-estimate li', { hasText: store })
    .getByText(/600/)
    .waitFor({ timeout: 15000 });
  await bp.locator('.cart-add-form button:not([type=button])').first().click();
  // The "added" panel leads straight to the one-page checkout.
  await bp.locator('.added-panel__sheet').waitFor({ timeout: 15000 });
  await bp.click('.added-panel__actions a.button--primary');
  await bp.waitForURL((url) => url.pathname === '/checkout', { timeout: 20000 });
  await bp.getByText(product.fr).first().waitFor({ timeout: 15000 });
});
await step('guest checks out with delivery to Alger', bp, async () => {
  const wilaya = await bp
    .locator('#checkout-wilaya option', { hasText: /^\s*16\b/ })
    .first()
    .getAttribute('value');
  await bp.selectOption('#checkout-wilaya', wilaya);
  await bp.selectOption('#checkout-destination', { index: 1 });
  // The seller's fee for this commune shows before the order is confirmed.
  await bp
    .locator('.fee-preview li', { hasText: store })
    .getByText(/600/)
    .waitFor({ timeout: 15000 });
  await bp.fill('#checkout-email', buyerEmail);
  await bp.getByLabel('Prénom', { exact: true }).fill('Samira');
  await bp.getByLabel('Nom', { exact: true }).fill('B.');
  await bp.fill('#checkout-phone', phone);
  // The note and the code sit behind « + … » links on the one-page checkout.
  await bp.locator('.checkout-more summary', { hasText: 'note pour le livreur' }).click();
  await bp.fill('#checkout-note', 'Sonner deux fois, 3e étage');
  await bp.locator('.checkout-more summary', { hasText: 'Code promo' }).click();
  await bp.fill('#checkout-coupon', coupon);
  for (const box of await bp.locator('.order-form input[type=checkbox]').all()) await box.check();
  await bp.click('.order-form button:not([type=button])');
  await bp.waitForURL(/\/(checkout|orders)\/[0-9a-f-]{36}/, { timeout: 20000 });
  // The order is placed at once; a review page appears only when something still needs the buyer.
  if (bp.url().includes('/checkout/')) {
    for (const box of await bp.locator('main form input[type=checkbox]').all()) await box.check();
    await bp.locator('main form button:not([type=button])').first().click();
    await bp.waitForURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 20000 });
  }
  await bp.getByText('600').first().waitFor();
  // The seller's code takes 10 % off its items.
  await bp
    .locator('.order-totals__discount', { hasText: coupon })
    .first()
    .waitFor({ timeout: 15000 });
  orderUrl = bp.url();
});
await step(
  'emails: buyer confirmation and set-password link, seller new-order notice',
  bp,
  async () => {
    await mailLink(buyerEmail, 'reset-password');
    const wanted = [/Nouvelle commande/i, /offre est en ligne/i];
    const end = Date.now() + 45000;
    let subjects = '';
    while (Date.now() < end) {
      subjects = (await mailSubjects(sellerEmail)).join(' | ');
      if (wanted.every((re) => re.test(subjects))) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!wanted.every((re) => re.test(subjects))) throw new Error(`seller emails: ${subjects}`);
  },
);

// --- Seller fulfils ---
await step('seller accepts, prepares, ships and reports delivery', sp, async () => {
  await sp.goto(`${SELLER}/orders`);
  await sp
    .locator('.seller-order-card', { hasText: product.fr })
    .first()
    .getByRole('link')
    .first()
    .click();
  await sp.waitForURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 15000 });
  sellerOrderId = sp.url().match(/orders\/([0-9a-f-]{36})/)[1];
  // The size, the courier note and the discount are on the order; the call is logged privately.
  await sp.getByText('Sonner deux fois, 3e étage').waitFor({ timeout: 15000 });
  await sp.getByText(`${product.fr} — ${size}`).first().waitFor();
  await sp.getByText(coupon).first().waitFor();
  await sp.fill('#note-body', 'Client joint, livraison demain matin');
  await sp.getByRole('button', { name: 'Ajouter la note' }).click();
  await sp
    .locator('.order-notes__list')
    .getByText('Client joint, livraison demain matin')
    .waitFor({ timeout: 15000 });
  // The parcel copy prints the seller's legal identity and the courier note.
  const orderPage = sp.url().split('?')[0];
  const slip = await sp.context().newPage();
  await slip.goto(`${orderPage}/print?lang=fr`);
  await slip
    .getByRole('heading', { name: 'Récapitulatif de commande' })
    .waitFor({ timeout: 15000 });
  if (legalAsked) await slip.getByText('197805010012345').waitFor();
  await slip.getByText('Sonner deux fois, 3e étage').waitFor();
  await slip.close();
  for (const action of ['ACCEPT', 'PREPARE', 'SHIP', 'REPORT_DELIVERY']) {
    const button = sp.locator(`button[name=action][value=${action}]`);
    // Preparing is optional: an accepted order may be shipped at once.
    if (action === 'PREPARE' && !(await button.count())) continue;
    await button.waitFor({ timeout: 15000 });
    // The courier is chosen when accepting: another one, with a tracking number at shipping.
    if (action === 'ACCEPT') {
      await sp.getByLabel('Autre transporteur').check();
      await sp.getByPlaceholder(/ZR Express/).fill('Yalidine');
    }
    if (action === 'SHIP') {
      await sp.locator('#ship-pick').selectOption('Yalidine');
      await sp.fill('#test-tracking', `YAL-${tag}`);
    }
    const confirm = sp.locator(
      `form:has(button[value=${action}]) input[type=checkbox][name=confirm]`,
    );
    if (await confirm.count()) await confirm.check();
    await button.click();
    await sp.waitForTimeout(1500);
    // « Modifier le suivi » while the parcel travels (owner, 2026-12-24).
    if (action === 'SHIP') {
      await sp.locator('.tracking-edit > summary', { hasText: 'Modifier le suivi' }).click();
      const form = sp.locator('.tracking-edit form', { has: sp.locator('#ship-pick') });
      if ((await form.locator('#test-tracking').inputValue()) !== `YAL-${tag}`)
        throw new Error('the number is not ready to correct');
      await form.locator('#ship-pick').selectOption('ZR Express');
      await form.locator('#test-tracking').fill(`ZR-${tag}`);
      await form.getByRole('button', { name: 'Enregistrer' }).click();
      await sp.getByText('Suivi mis à jour').waitFor({ timeout: 15000 });
      const link = sp.getByRole('link', { name: 'Suivre mon colis' });
      if ((await link.getAttribute('href')) !== 'https://www.zrexpress.net/en/track')
        throw new Error('wrong carrier page');
    }
  }
});

// --- Buyer sets a password, confirms receipt, reviews, asks for help ---
await step('buyer sets a password from the email and signs in', bp, async () => {
  await bp.goto(await mailLink(buyerEmail, 'reset-password'));
  await bp.locator('input[type=password]').first().fill(password);
  const second = bp.locator('input[type=password]').nth(1);
  if (await second.count()) await second.fill(password);
  await bp.locator('main form button:not([type=button])').first().click();
  await bp.waitForTimeout(2000);
  await bp.goto(`${SHOP}/login`);
  await bp.fill('#login-email', buyerEmail);
  await bp.fill('#login-password', password);
  await bp.locator('form:has(#login-password) button:not([type=button])').click();
  await bp.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
});
await step('buyer confirms receipt and rates the item', bp, async () => {
  await bp.goto(orderUrl);
  // The new number, the carrier's page and the number to copy.
  await bp.getByText(`ZR-${tag}`).waitFor({ timeout: 15000 });
  const track = bp.getByRole('link', { name: /Suivre mon colis|تتبع طردي/ });
  if ((await track.getAttribute('rel')) !== 'noopener noreferrer') throw new Error('unsafe link');
  await bp.getByRole('button', { name: /Copier le numéro|نسخ الرقم/ }).waitFor();
  const receipt = bp
    .locator('form:has(input[name=sellerOrderId])', { hasText: /reçu|Confirmer/i })
    .first();
  for (const box of await receipt.locator('input[type=checkbox]').all()) await box.check();
  await receipt.locator('button:not([type=button])').click();
  // The shop has its own rating; this is the item's, the one with a comment.
  const review = bp
    .locator('form.review-form:has(textarea), .review-form form:has(textarea)')
    .first();
  await review.waitFor({ timeout: 20000 });
  await review.locator('.review-stars label').last().click();
  await review.locator('textarea').fill('Très beau tapis, conforme à la description.');
  await review.getByRole('button', { name: 'Publier mon avis' }).click();
  await bp.locator('.notice.success[role=status]').first().waitFor({ timeout: 15000 });
});
await step('buyer opens a support request', bp, async () => {
  await bp.goto(orderUrl);
  await bp.locator('a[href*="/support"][href*="sellerOrderId="]').first().click();
  await bp.selectOption('#support-action', { index: 1 });
  await bp.fill('#support-body', 'Pouvez-vous me donner l’entretien conseillé pour ce tapis ?');
  await bp.locator('form:has(#support-body) button:not([type=button])').click();
  // Saved: the message appears in the case history (not just in the text box).
  await bp
    .locator('ol li', { hasText: 'Pouvez-vous me donner' })
    .first()
    .waitFor({ timeout: 15000 });
});
await step('seller replies to the support request', sp, async () => {
  await sp.goto(`${SELLER}/support?lang=fr&staff=0`);
  await sp
    .locator('.seller-order-card', { hasText: store })
    .first()
    .getByRole('link')
    .first()
    .click();
  await sp.fill('#support-body', 'Aspirez sans brosse rotative et lavez à froid.');
  await sp.locator('form:has(#support-body) button:not([type=button])').click();
  await sp.getByText('Aspirez sans brosse').first().waitFor({ timeout: 15000 });
});
await step('a customer message waits until the shop answers or closes it', sp, async () => {
  const chat = `${SHOP}/messages/${sellerOrderId}?lang=fr`;
  const thread = `${SELLER}/messages/${sellerOrderId}?lang=fr`;
  const write = async (page, address, text) => {
    await page.goto(address, { waitUntil: 'networkidle' });
    await page.locator('.chat__composer textarea').fill(text);
    await page.locator('.chat__composer button').click();
    await page.locator('.chat__bubble', { hasText: text }).waitFor({ timeout: 15000 });
  };
  const label = async () => {
    await sp.goto(`${SELLER}/messages?lang=fr`, { waitUntil: 'networkidle' });
    // Closed conversations are kept apart, folded.
    const folded = sp.locator('.closed-threads > summary');
    if (await folded.count()) await folded.click();
    return sp
      .locator('.thread-list li', { hasText: sellerOrderId.slice(0, 8).toUpperCase() })
      .locator('.badge')
      .innerText();
  };
  const expectLabel = async (wanted) => {
    const seen = await label();
    if (seen !== wanted) throw new Error(`conversation is « ${seen} », expected « ${wanted} »`);
  };
  await write(bp, chat, `Bonjour, livraison demain ? ${tag}`);
  await expectLabel('À répondre');
  // The bell names it and opens it; reading it is not answering it.
  await sp.locator('.notification-bell').click();
  await sp.locator('.bell-panel .note-row--message', { hasText: 'livraison demain' }).click();
  await sp.waitForURL(/\/messages\//, { timeout: 15000 });
  await expectLabel('À répondre');
  await sp.goto(thread, { waitUntil: 'networkidle' });
  await sp.getByRole('button', { name: /Fermer — c’est réglé/ }).click();
  await sp.locator('.chat__close').waitFor({ state: 'detached', timeout: 15000 });
  await expectLabel('Fermée');
  if (await sp.locator('.bell-panel .note-row--message', { hasText: 'livraison demain' }).count())
    throw new Error('still in the bell after closing');
  // The customer writes again: it comes back by itself; an answer settles it.
  await write(bp, chat, `Et le matin ? ${tag}`);
  await expectLabel('À répondre');
  await write(sp, thread, `Oui, avant midi. ${tag}`);
  await expectLabel('Répondu');
  // An answered conversation closes too, straight from the list (owner, 2026-12-24).
  await sp
    .locator('.thread-list li', { hasText: sellerOrderId.slice(0, 8).toUpperCase() })
    .getByRole('button', { name: /Fermer/ })
    .click();
  await sp.locator('.closed-threads').waitFor({ timeout: 15000 });
  await expectLabel('Fermée');
});
// --- « Retours » (owner, 2026-12-24): a second order, refused at the door ---
const stockNow = async () => {
  await sp.goto(`${SELLER}/offers/quick?lang=fr`, { waitUntil: 'networkidle' });
  return Number(
    await sp
      .locator('main :has(input[name^="stock-"])', { hasText: sold })
      .last()
      .locator('input[name^="stock-"]')
      .inputValue(),
  );
};
let refusedUrl = '';
let refusedId = '';
let stockBefore = 0;
await step('buyer orders again; the parcel is refused and the shop says why', sp, async () => {
  stockBefore = await stockNow();
  await bp.goto(`${SHOP}/search?query=${encodeURIComponent(product.fr)}`);
  await bp.getByRole('link', { name: product.fr }).first().click();
  await bp.waitForURL(/\/product\//, { timeout: 20000 });
  await bp.locator('.cart-add-form button:not([type=button])').first().click();
  await bp.locator('.added-panel__sheet').waitFor({ timeout: 15000 });
  await bp.click('.added-panel__actions a.button--primary');
  await bp.waitForURL((url) => url.pathname === '/checkout', { timeout: 20000 });
  const wilaya = await bp
    .locator('#checkout-wilaya option', { hasText: /^\s*16\b/ })
    .first()
    .getAttribute('value');
  await bp.selectOption('#checkout-wilaya', wilaya);
  await bp.selectOption('#checkout-destination', { index: 1 });
  await bp.getByLabel('Prénom', { exact: true }).fill('Samira');
  await bp.getByLabel('Nom', { exact: true }).fill('B.');
  await bp.fill('#checkout-phone', phone);
  for (const box of await bp.locator('.order-form input[type=checkbox][required]').all())
    await box.check();
  await bp.click('.order-form button:not([type=button])');
  await bp.waitForURL(/\/(checkout|orders)\/[0-9a-f-]{36}/, { timeout: 20000 });
  if (bp.url().includes('/checkout/')) {
    for (const box of await bp.locator('main form input[type=checkbox]').all()) await box.check();
    await bp.locator('main form button:not([type=button])').first().click();
    await bp.waitForURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 20000 });
  }
  refusedUrl = bp.url();
  // The newest order is this one.
  await sp.goto(`${SELLER}/orders?lang=fr`);
  await sp
    .locator('.seller-order-card', { hasText: product.fr })
    .first()
    .getByRole('link')
    .first()
    .click();
  await sp.waitForURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 15000 });
  refusedId = sp.url().match(/orders\/([0-9a-f-]{36})/)[1];
  if (refusedId === sellerOrderId) throw new Error('the second order is not first in the list');
  for (const action of ['ACCEPT', 'SHIP']) {
    const button = sp.locator(`button[name=action][value=${action}]`);
    await button.waitFor({ timeout: 15000 });
    if (action === 'SHIP') {
      await sp.locator('#ship-pick').selectOption('Yalidine');
      await sp.fill('#test-tracking', `RET-${tag}`);
    }
    await button.click();
    await sp.waitForTimeout(1500);
  }
  if ((await stockNow()) !== stockBefore - 1) throw new Error('the order did not take its piece');
  await sp.goto(`${SELLER}/orders/${refusedId}?lang=fr`);
  await sp.locator('summary', { hasText: 'chec de livraison' }).click();
  await sp.selectOption('#failure-reason', 'REFUSED');
  await sp.getByRole('button', { name: 'Confirmer l’échec' }).click();
  await sp.locator('.return-panel').getByText('Colis refusé').waitFor({ timeout: 15000 });
});
await step('the buyer reads that nothing is owed, and why', bp, async () => {
  await bp.goto(`${refusedUrl.split('?')[0]}?lang=fr`);
  await bp.getByText('Vous n’avez rien à payer').waitFor({ timeout: 15000 });
  await bp.getByText('Raison indiquée : Colis refusé').waitFor();
  await bp
    .getByRole('link', { name: /Écrire à la boutique/ })
    .first()
    .waitFor();
});
await step('the team sees the parcel coming back', st, async () => {
  await st.goto(`${SELLER}/admin/returns?lang=fr`);
  await st
    .locator('.return-panel', { hasText: store })
    .getByText('À récupérer')
    .waitFor({ timeout: 15000 });
  await st.goto(`${SELLER}/admin/orders/${refusedId}?lang=fr`);
  await st.locator('.return-panel').getByText('Colis refusé').waitFor({ timeout: 15000 });
});
await step(
  'the shop collects it, pays the return, and the piece is back in stock',
  sp,
  async () => {
    await sp.goto(`${SELLER}/returns?lang=fr`);
    const card = sp.locator('.return-panel', { hasText: refusedId.slice(0, 8).toUpperCase() });
    await card.locator('summary', { hasText: 'J’ai récupéré le colis' }).click();
    await card.getByLabel(/Frais de retour payés/).fill('250');
    await card.getByRole('button', { name: 'Remettre en stock' }).click();
    await card.waitFor({ state: 'detached', timeout: 15000 });
    if ((await stockNow()) !== stockBefore) throw new Error('the piece is not back in stock');
    await sp.goto(`${SELLER}/returns?lang=fr&view=RECEIVED`);
    await sp.locator('.return-panel').getByText(/250/).waitFor({ timeout: 15000 });
  },
);
// --- « Bilan » (owner, 2026-12-24): purchase price, an expense, and what is left ---
await step(
  'the shop gives its purchase price and an expense, and reads its profit',
  sp,
  async () => {
    await sp.goto(`${SELLER}/accounts/costs?lang=fr`);
    const cost = sp.locator('.costs-form li', { hasText: sold }).locator('input[name^="cost-"]');
    await cost.fill('100');
    await sp.getByRole('button', { name: 'Enregistrer' }).click();
    await sp.getByRole('button', { name: /✓ Enregistré/ }).waitFor({ timeout: 15000 });
    await sp.goto(`${SELLER}/accounts?lang=fr`);
    await sp.locator('summary', { hasText: 'Ajouter une dépense' }).click();
    await sp.selectOption('#expense-category', 'ADS');
    await sp.fill('#expense-amount', '300');
    await sp.fill('#expense-note', `Facebook ${tag}`);
    await sp.getByRole('button', { name: 'Ajouter la dépense' }).click();
    await sp.locator('.expense-list', { hasText: `Facebook ${tag}` }).waitFor({ timeout: 15000 });
    const lines = sp.locator('.money-lines');
    for (const wanted of [
      /Ventes/,
      /Achat des produits vendus/,
      /Frais de retour/,
      /Autres dépenses/,
    ])
      await lines.getByText(wanted).waitFor({ timeout: 5000 });
    // The export adds up to the profit shown.
    const month = new Date(Date.now() + 3_600_000).toISOString().slice(0, 7);
    const file = await sp.request.get(`${SELLER}/accounts/export?month=${month}`);
    const rows = (await file.text())
      .split(/\r?\n/)
      .filter((row) => /^\W*Bilan/.test(row))
      .map((row) => Number(row.split(/[;,]/).at(-1).replace(/"/g, '')));
    const profit = rows.pop();
    const sum = rows.reduce((total, value) => total + value, 0);
    if (!rows.length || Math.abs(sum - profit) > 0.01)
      throw new Error(`the lines give ${sum}, the profit says ${profit}`);
    if (!rows.includes(-250) || !rows.includes(-300) || !rows.includes(-100))
      throw new Error(`missing cost in ${rows.join(' ')}`);
  },
);
await step(
  'sold out: buyer asks for a back-in-stock alert; the restock email arrives',
  sp,
  async () => {
    // The seller empties the stock with the quick update page (one offer in this store).
    await sp.goto(`${SELLER}/offers/quick?lang=fr`);
    const stock = sp
      .locator('main :has(input[name^="stock-"])', { hasText: sold })
      .last()
      .locator('input[name^="stock-"]');
    const before = await stock.inputValue();
    await stock.fill('0');
    await sp.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await sp.getByText('Offres enregistrées : 1').waitFor({ timeout: 15000 });
    // The signed-in buyer asks to be told when it is back.
    await bp.goto(`${SHOP}/search?query=${encodeURIComponent(product.fr)}`);
    await bp.getByRole('link', { name: product.fr }).first().click();
    await bp.waitForURL(/\/product\//, { timeout: 20000 });
    // The shop keeps a product page's data for a short while: the change shows within 90 s.
    const alertMe = bp.getByRole('button', { name: 'M’avertir du retour en stock' });
    const started = Date.now();
    while (!(await alertMe.count()) && Date.now() - started < 90_000) {
      await bp.reload();
      await bp.waitForTimeout(5000);
    }
    console.log(`INFO | sold-out shown after ${Math.round((Date.now() - started) / 1000)} s`);
    await alertMe.click({ timeout: 15000 });
    await bp.getByText('Nous vous écrirons une fois').waitFor({ timeout: 15000 });
    // Restocked: the outbox dispatcher emails the buyer once.
    await sp.goto(`${SELLER}/offers/quick?lang=fr`);
    await stock.fill(before === '0' ? '5' : before);
    await sp.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await sp.getByText('Offres enregistrées : 1').waitFor({ timeout: 15000 });
    await mailLink(buyerEmail, '/product/p-');
    if (!(await mailSubjects(buyerEmail)).some((subject) => /De retour en stock/.test(subject)))
      throw new Error('no back-in-stock email');
  },
);
await step('buyer asks about the product; the seller answers publicly', bp, async () => {
  await bp.goto(`${SHOP}/search?query=${encodeURIComponent(product.fr)}`);
  await bp.getByRole('link', { name: product.fr }).first().click();
  const question = `Les couleurs passent-elles au lavage ? ${tag}`;
  await bp.getByLabel('Votre question').fill(question);
  await bp.getByRole('button', { name: 'Envoyer la question' }).click();
  await bp.getByText('Question envoyée').waitFor({ timeout: 15000 });
  const productUrl = bp.url();
  await sp.goto(`${SELLER}/questions?lang=fr`);
  const card = sp.locator('article', { hasText: question });
  await card.locator('textarea').fill('Non, couleurs naturelles grand teint.');
  await card.getByRole('button', { name: 'Répondre', exact: true }).click();
  await card.getByText('Réponse publiée.').waitFor({ timeout: 15000 });
  await bp.goto(productUrl);
  await bp.getByText('Non, couleurs naturelles grand teint.').waitFor({ timeout: 15000 });
});
await step('holiday mode: the store closes until a date, then reopens', sp, async () => {
  await sp.goto(`${SELLER}/account?lang=fr`);
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await sp.fill('#holiday-until', day);
  await sp.getByRole('button', { name: 'Activer le mode congé' }).click();
  await sp.getByText('Boutique en congé jusqu’au').waitFor({ timeout: 15000 });
  await bp.goto(`${SHOP}/search?query=${encodeURIComponent(product.fr)}`);
  // The shop keeps its lists for a minute: closing, then reopening, shows within 90 s.
  const listed = async () => {
    await bp.reload();
    await bp.waitForTimeout(3000);
    return (await bp.locator('.product-card', { hasText: product.fr }).count()) > 0;
  };
  const until = async (wanted) => {
    for (const end = Date.now() + 90_000; Date.now() < end; await bp.waitForTimeout(3000))
      if ((await listed()) === wanted) return true;
    return false;
  };
  if (!(await until(false))) throw new Error('product still listed during the holiday');
  await sp.getByRole('button', { name: 'Rouvrir maintenant' }).click();
  await sp.getByRole('button', { name: 'Activer le mode congé' }).waitFor({ timeout: 15000 });
  if (!(await until(true))) throw new Error('product not listed again after the holiday');
});
await step('staff sees the dashboard', st, async () => {
  await st.goto(`${SELLER}/admin`);
  await st.getByRole('heading', { name: 'Tableau de bord' }).waitFor({ timeout: 15000 });
});

// KEEP_DATA=1 leaves the vendor, product and buyer in place (e.g. for deployed-shop.mjs).
await step('session cookies are HttpOnly, Secure and SameSite', bp, async () => {
  // Signed-in buyer (shop) and seller (Seller Center): tokens out of reach of page scripts,
  // HTTPS only, not sent on cross-site requests that could change data.
  const wanted = [
    [bp, 'atlas_customer_session', ['Lax', 'Strict']],
    [sp, 'atlas_seller_session', ['Lax']],
  ];
  for (const [page, name, sameSite] of wanted) {
    const cookie = (await page.context().cookies()).find((item) => item.name === name);
    if (!cookie) throw new Error(`${name} missing`);
    if (!cookie.httpOnly || !cookie.secure || !sameSite.includes(cookie.sameSite))
      throw new Error(
        `${name}: httpOnly=${cookie.httpOnly} secure=${cookie.secure} sameSite=${cookie.sameSite}`,
      );
  }
});
if (process.env.KEEP_DATA === '1') console.log('SKIP | account deletion (KEEP_DATA=1)');
else
  await step('staff delete the customer account, then the vendor account', st, async () => {
    await st.goto(`${SELLER}/admin/customers?lang=fr&email=${encodeURIComponent(buyerEmail)}`);
    const customer = st.locator('li', { hasText: buyerEmail });
    await customer.locator('input[name=confirm]').check();
    await customer.locator('button').click();
    // Deleted: the account no longer matches its old email.
    await customer.waitFor({ state: 'detached', timeout: 15000 });
    await st.goto(`${SELLER}/admin/sellers`);
    await st.locator('tr', { hasText: store }).getByRole('link').click();
    const zone = st.locator('.danger-zone');
    await zone.locator('input[name=confirm]').check();
    await zone.locator('button').click();
    await st.getByText('Supprimé').first().waitFor({ timeout: 15000 });
    // Both logins are gone.
    const shop = await (await context(390)).newPage();
    await shop.goto(`${SHOP}/login`);
    await shop.fill('#login-email', buyerEmail);
    await shop.fill('#login-password', password);
    await shop.locator('form:has(#login-password) button:not([type=button])').click();
    await shop.locator('[role=alert]').first().waitFor({ timeout: 15000 });
    const seller = await (await context()).newPage();
    await seller.goto(`${SELLER}/login`);
    await seller.fill('#login-email', sellerEmail);
    await seller.fill('#login-password', password);
    await seller.locator('form.auth-form button:not([type=button])').last().click();
    await seller.locator('[role=alert]').first().waitFor({ timeout: 15000 });
  });

await browser.close();
for (const r of results) console.log(r.join(' | '));
process.exitCode = failed ? 1 : 0;
