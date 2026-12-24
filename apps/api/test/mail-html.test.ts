import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mailHtml, mailLocale } from '../src/notifications/mail-html.js';
import { MAIL_LOGO } from '../src/notifications/mail-logo.js';
import {
  customerOrderStatusMail,
  passwordResetMail,
  sellerInvitationMail,
  verifyEmailMail,
} from '../src/notifications/mail-templates.js';

const link = 'https://atlasdz.shop/reset-password?token=abc&lang=fr';

test('the look carries the logo, the title and one button, in each language', () => {
  for (const [locale, button] of [
    ['fr', 'Choisir mon mot de passe'],
    ['ar', 'اختيار كلمة المرور'],
    ['en', 'Choose my password'],
  ] as const) {
    const mail = passwordResetMail('a@example.dz', locale, link);
    const html = mailHtml(mail);
    assert.equal(mailLocale(mail), locale);
    assert.ok(html.includes('src="cid:atlas-logo"') && html.includes('alt="atlas dz"'));
    assert.ok(html.includes(`>${button}</a>`), button);
    assert.ok(html.includes(`dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`));
    assert.ok(html.includes('href="https://atlasdz.shop/reset-password?token=abc&amp;lang=fr"'));
  }
  assert.deepEqual([...MAIL_LOGO.subarray(1, 4)], [0x50, 0x4e, 0x47]);
});

test('a shop’s name can never add code or a link to the message', () => {
  const html = mailHtml(
    sellerInvitationMail('a@example.dz', 'fr', '<img src=x onerror=alert(1)>"', link),
  );
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;&quot;'));
});

test('the last link is the button; a carrier’s page stays a link', () => {
  const html = mailHtml(
    customerOrderStatusMail(
      'a@example.dz',
      'fr',
      'SHIPPED',
      'Boutique',
      'https://atlasdz.shop/orders/1?lang=fr',
      {
        carrier: 'Yalidine',
        trackingReference: 'YAL-1',
        url: 'https://yalidine.com/suivre-un-colis/',
      },
    ),
  );
  assert.ok(html.includes('>Voir la commande</a>'));
  assert.ok(html.includes('>https://yalidine.com/suivre-un-colis/</a>'));
  assert.equal(html.match(/bgcolor="#2957f5"/g)?.length, 1);
});

test('the title is the subject without the brand, and the signature is the footer', () => {
  const html = mailHtml(verifyEmailMail('a@example.dz', 'fr', 'https://atlasdz.shop/verify-email'));
  assert.match(html, /<h1[^>]*>Confirmez votre adresse <span[^>]*>e-mail<\/span><\/h1>/);
  assert.ok(!/<p[^>]*>Atlas DZ<\/p>/.test(html));
});
