import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legalContent, legalFacts, LEGAL_PAGES } from './legal-content.ts';

test('public brand fallback does not fabricate legal facts or mark incomplete pages reviewed', () => {
  const facts = legalFacts({ ATLAS_LEGAL_REVIEWED: 'true' }, 'fr');
  assert.equal(facts.name, 'Atlas DZ — Algérie');
  assert.equal(facts.reviewed, false);
  for (const locale of ['fr', 'ar', 'en'] as const) {
    for (const page of LEGAL_PAGES) {
      const content = legalContent(page, locale, facts);
      assert.ok(content.sections.every((section) => section.paragraphs.every(Boolean)));
      assert.doesNotMatch(JSON.stringify(content), /\[à compléter\]|\[يُستكمل\]|undefined/);
    }
  }
});
