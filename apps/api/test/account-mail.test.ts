import assert from 'node:assert/strict';
import { test } from 'node:test';
import pino from 'pino';
import {
  guestAccountMail,
  newSellerOrderMail,
  passwordResetMail,
  sellerInvitationMail,
  verifyEmailMail,
} from '../src/notifications/mail-templates.js';
import {
  AccountMailer,
  AccountOnlyMailer,
  LogMailer,
  type Mailer,
} from '../src/notifications/mailer.js';

const logger = pino({ level: 'silent' });
const link = 'https://shop.example/x';

test('only address confirmation and forgotten password are marked, in every language', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    for (const mail of [
      verifyEmailMail('a@example.dz', locale, link),
      passwordResetMail('a@example.dz', locale, link),
    ])
      assert.equal(mail.account, true, mail.subject);
    for (const mail of [
      guestAccountMail('a@example.dz', locale, link),
      sellerInvitationMail('a@example.dz', locale, 'Boutique', link),
    ])
      assert.equal(mail.account, undefined, mail.subject);
    assert.equal(
      newSellerOrderMail('a@example.dz', locale, link, '100', 'demain').account,
      undefined,
    );
  }
});

test('account e-mails take their own provider, the others the usual one', async () => {
  const [account, usual] = [new LogMailer(), new LogMailer()];
  const mailer = new AccountMailer(account, usual, logger);
  await mailer.send(passwordResetMail('a@example.dz', 'fr', link));
  await mailer.send({ to: 'b@example.dz', subject: 'Commande', text: 'x' });
  assert.deepEqual(
    [account.sent.map((mail) => mail.to), usual.sent.map((mail) => mail.to)],
    [['a@example.dz'], ['b@example.dz']],
  );
});

test('when their provider refuses, the usual one sends them', async () => {
  const refuses: Mailer = { send: () => Promise.reject(new Error('daily limit')) };
  const usual = new LogMailer();
  await new AccountMailer(refuses, usual, logger).send(verifyEmailMail('a@example.dz', 'fr', link));
  assert.equal(usual.sent.length, 1);
});

test('with the account scope, no other e-mail leaves', async () => {
  const inner = new LogMailer();
  const mailer = new AccountOnlyMailer(inner, logger);
  await mailer.send(verifyEmailMail('a@example.dz', 'fr', link));
  await mailer.send(guestAccountMail('b@example.dz', 'fr', link));
  await mailer.send({ to: 'c@example.dz', subject: 'Commande', text: 'x' });
  assert.deepEqual(
    inner.sent.map((mail) => mail.to),
    ['a@example.dz'],
  );
});
