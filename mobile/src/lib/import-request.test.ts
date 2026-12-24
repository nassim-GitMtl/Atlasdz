import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_DRAFT,
  detailKind,
  draftWithQuery,
  importPhone,
  importRequestMessage,
  normalizeLink,
  parseDraft,
  restoreDraft,
  stepProblem,
  storeDraft,
  type ImportDraft,
} from './import-request.ts';

// The questionnaire approved on canvas MyLWzqzJw6Xp7tYZ67z2hH (owner, 2026-12-23).
const full: ImportDraft = {
  ...EMPTY_DRAFT,
  product: 'air jordan 4',
  link: 'https://www.aliexpress.com/item/1.html',
  category: 'shoes',
  detail: '42',
  color: 'Noir et rouge',
  quantity: 1,
  budget: '10to20k',
  when: 'month',
  mode: 'office',
  place: { id: 'c1', commune: 'Bab Ezzouar', wilaya: 'Alger', code: '16' },
  firstName: 'Nadia',
  lastName: 'Belkacem',
  phone: '0555123456',
};

test('a pasted link keeps working without https and anything else is refused', () => {
  assert.equal(normalizeLink('  '), '');
  assert.equal(normalizeLink('https://a.com/x'), 'https://a.com/x');
  assert.equal(
    normalizeLink('www.aliexpress.com/item/1.html'),
    'https://www.aliexpress.com/item/1.html',
  );
  assert.equal(normalizeLink('shein.com/p/2'), 'https://shein.com/p/2');
  assert.equal(normalizeLink('javascript:alert(1)'), null);
  assert.equal(normalizeLink('ftp://a.com/x'), null);
  assert.equal(normalizeLink('pas un lien'), null);
  assert.equal(normalizeLink(`https://a.com/${'x'.repeat(500)}`), null);
});

test('each step says what is missing before « Continuer »', () => {
  assert.equal(stepProblem({ ...full, product: 'ab' }, 1), 'product');
  assert.equal(stepProblem({ ...full, link: 'pas un lien' }, 1), 'link');
  assert.equal(stepProblem({ ...full, category: null }, 2), 'category');
  assert.equal(stepProblem({ ...full, quantity: 0 }, 3), 'quantity');
  assert.equal(stepProblem({ ...full, detail: 'x'.repeat(121) }, 3), 'detail');
  assert.equal(stepProblem({ ...full, budget: null }, 4), 'budget');
  assert.equal(stepProblem({ ...full, when: null }, 4), 'when');
  assert.equal(stepProblem({ ...full, place: null }, 5), 'place');
  // Name and phone too (owner, 2026-12-23: « need name and phone number as well »).
  assert.equal(stepProblem({ ...full, firstName: ' N ' }, 5), 'firstName');
  assert.equal(stepProblem({ ...full, lastName: '' }, 5), 'lastName');
  assert.equal(stepProblem({ ...full, phone: '' }, 5), 'phone');
  assert.equal(stepProblem({ ...full, phone: '021 23 45 67' }, 5), 'phone');
  for (const step of [1, 2, 3, 4, 5] as const) assert.equal(stepProblem(full, step), null);
});

test('the phone is an Algerian mobile, kept the way the shop dials it', () => {
  assert.equal(importPhone('0555 12 34 56'), '0555123456');
  assert.equal(importPhone('+213 555-12-34-56'), '0555123456');
  assert.equal(importPhone('00213 6 61 23 45 67'), '0661234567');
  assert.equal(importPhone('213771234567'), '0771234567');
  assert.equal(importPhone('0215123456'), null);
  assert.equal(importPhone('055512345'), null);
  assert.equal(importPhone('05551234567'), null);
});

test('the details asked depend on the category', () => {
  assert.equal(detailKind('shoes'), 'shoeSize');
  assert.equal(detailKind('clothes'), 'clothesSize');
  assert.equal(detailKind('phones'), 'model');
  assert.equal(detailKind('beauty'), 'notes');
  assert.equal(detailKind(null), 'notes');
});

test('the shop receives one clear message with every answer', () => {
  assert.equal(
    importRequestMessage(full, 'fr'),
    [
      '📦 Demande d’importation',
      'Produit : air jordan 4',
      'Lien : https://www.aliexpress.com/item/1.html',
      'Catégorie : Chaussures',
      'Pointure : 42',
      'Couleur : Noir et rouge',
      'Quantité : 1',
      'Budget : 10 000 à 20 000 DA',
      'Pour quand : Dans le mois',
      'Livraison : Au bureau du transporteur · Bab Ezzouar, Alger (16)',
      'Nom : Nadia Belkacem',
      'Téléphone : 0555123456',
    ].join('\n'),
  );
  // Empty answers are left out; the longest request still fits a message (2 000 characters).
  const short = importRequestMessage(
    {
      ...full,
      link: '',
      detail: '',
      color: '',
      category: 'other',
      budget: 'unknown',
      when: 'asap',
      mode: 'home',
    },
    'fr',
  );
  assert.ok(!short.includes('Lien') && !short.includes('Couleur') && !short.includes('Précisions'));
  assert.ok(short.includes('Budget : Je ne sais pas') && short.includes('Livraison : À domicile'));
  const longest = importRequestMessage(
    {
      ...full,
      product: 'p'.repeat(600),
      link: `https://a.com/${'l'.repeat(480)}`,
      detail: 'd'.repeat(120),
      color: 'c'.repeat(60),
      firstName: 'f'.repeat(59),
      lastName: 'n'.repeat(59),
    },
    'ar',
  );
  assert.ok(longest.length <= 2000, String(longest.length));
});

test('the server takes only a complete, well-formed request', () => {
  assert.deepEqual(
    parseDraft(JSON.parse(JSON.stringify({ ...full, link: 'www.aliexpress.com/item/1.html' }))),
    full,
  );
  assert.equal(parseDraft({ ...full, category: 'weapons' }), null);
  assert.equal(parseDraft({ ...full, budget: 'free' }), null);
  assert.equal(parseDraft({ ...full, quantity: 1000 }), null);
  assert.equal(parseDraft({ ...full, product: '  a ' }), null);
  assert.equal(parseDraft({ ...full, place: null }), null);
  assert.equal(parseDraft({ ...full, phone: '' }), null);
  assert.equal(parseDraft({ ...full, phone: 42 }), null);
  assert.deepEqual(parseDraft({ ...full, firstName: ' Nadia ', phone: '+213 555 12 34 56' }), full);
  assert.equal(parseDraft('nope'), null);
});

test('a draft is kept 7 days, so signing in never loses the answers', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const saved = storeDraft({ ...full, budget: null }, 4, now);
  assert.deepEqual(restoreDraft(saved, now + 6 * 86_400_000), {
    draft: { ...full, budget: null },
    step: 4,
  });
  assert.equal(restoreDraft(saved, now + 8 * 86_400_000), null);
  assert.equal(restoreDraft('{oops', now), null);
  assert.equal(restoreDraft(JSON.stringify({ savedAt: now, step: 9, draft: full }), now), null);
  // Saved before the name and phone were asked: kept, with those still to fill in.
  const older = Object.fromEntries(
    Object.entries(full).filter(([key]) => !['firstName', 'lastName', 'phone'].includes(key)),
  );
  assert.deepEqual(
    restoreDraft(JSON.stringify({ v: 1, savedAt: now, step: 6, draft: older }), now),
    {
      draft: { ...full, firstName: '', lastName: '', phone: '' },
      step: 6,
    },
  );
});

test('what was searched starts the request', () => {
  assert.equal(draftWithQuery('  air jordan 4 ').product, 'air jordan 4');
  assert.equal(draftWithQuery('x'.repeat(700)).product.length, 600);
  assert.deepEqual(draftWithQuery(undefined), EMPTY_DRAFT);
});
