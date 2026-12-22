import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { supportEndNotice, supportStartNotice } from '../src/support/support-notice.js';

describe('« Agir comme cette boutique » notices to the shop', () => {
  it('says until when the Atlas DZ team acts, in Algiers time, French and Arabic', () => {
    const notice = supportStartNotice('2026-12-22T15:30:00.000Z');
    assert.equal(notice.topic, 'ACCOUNT');
    assert.match(notice.subject, /équipe Atlas DZ/);
    assert.match(notice.body, /16:30/);
    assert.match(notice.body, /فريق/);
  });

  it('lists what was done, once per kind, or says nothing changed', () => {
    const done = supportEndNotice([
      'order.accepted',
      'order.accepted',
      'seller.holiday_set',
      'something.new_thing',
    ]);
    assert.match(done.body, /order\.accepted × 2/);
    assert.match(done.body, /seller\.holiday_set/);
    assert.match(done.body, /something\.new_thing/);
    assert.match(supportEndNotice([]).body, /Aucune modification/);
  });

  it('stays within the ticket limits', () => {
    const many = supportEndNotice(Array.from({ length: 500 }, (_, i) => `kind.k${i}`));
    assert.ok(many.body.length <= 2000);
    assert.ok(many.subject.length >= 3 && many.subject.length <= 120);
  });
});
