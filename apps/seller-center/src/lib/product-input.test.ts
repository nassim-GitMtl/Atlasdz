import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { productProposalIssue } from '@atlas/contracts';
import { emptyProductValues, parseProductValues, parseProductReview } from './product-input.ts';
test('one-save product includes validated selling details and keeps legacy proposals unchanged', () => {
  const values = {
    ...emptyProductValues,
    requestId: randomUUID(),
    categoryId: randomUUID(),
    titleFr: 'Panier',
    titleAr: 'سلة',
    descriptionFr:
      'Panier tressé à la main en fibre de palmier, 40 cm de large, idéal pour le marché et le rangement.',
    descriptionAr:
      'سلة مضفورة يدويًا من سعف النخيل بعرض 40 سم، مثالية للسوق وللتخزين في البيت وللهدايا أيضًا وللمطبخ.',
    spec_brand: 'Sans marque',
    spec_model: 'Panier 40 cm',
    selling: 'yes',
    price: '2500,50',
    quantity: '4',
    handlingDays: '2',
  };
  const parsed = parseProductValues(values);
  assert.ok(parsed.success);
  assert.deepEqual(parsed.data.initialOffer, {
    priceMinor: 250050,
    availableQuantity: 4,
    handlingDays: 2,
  });
  for (const patch of [
    { price: '0' },
    { price: '-2' },
    { quantity: '1.5' },
    { handlingDays: '31' },
  ])
    assert.equal(parseProductValues({ ...values, ...patch }).success, false);
  const legacy = parseProductValues({ ...values, selling: '' });
  assert.ok(legacy.success);
  assert.equal(legacy.data.initialOffer, undefined);
});
test('accepts one language, validates identifiers and text bounds without losing entered text', () => {
  const values = {
    ...emptyProductValues,
    requestId: randomUUID(),
    revisionOfSubmissionId: '',
    categoryId: randomUUID(),
    titleFr: ' Test ',
    titleAr: ' تجربة ',
    descriptionFr:
      'Panier tressé à la main en fibre de palmier, 40 cm de large, idéal pour le marché et le rangement.',
    descriptionAr:
      'سلة مضفورة يدويًا من سعف النخيل بعرض 40 سم، مثالية للسوق وللتخزين في البيت وللهدايا أيضًا وللمطبخ.',
    spec_brand: 'Sans marque',
    spec_model: 'Panier 40 cm',
  };
  const parsed = parseProductValues(values);
  assert.ok(parsed.success);
  assert.equal(parsed.data.title.fr, 'Test');
  assert.equal(values.titleFr, ' Test ');
  // One language is enough (owner, 2026-12-11): an empty one is left out.
  const arabicOnly = parseProductValues({ ...values, titleFr: ' ', descriptionFr: '' });
  assert.ok(arabicOnly.success);
  assert.equal(arabicOnly.data.title.fr, undefined);
  for (const patch of [
    { titleFr: 'x'.repeat(501) },
    { descriptionAr: 'x'.repeat(8001) },
    { requestId: 'bad' },
  ])
    assert.equal(parseProductValues({ ...values, ...patch }).success, false);
});
test('accepts an immutable revision source, rejects malformed identifiers and preserves form values', () => {
  const values = {
    ...emptyProductValues,
    requestId: randomUUID(),
    revisionOfSubmissionId: randomUUID(),
    categoryId: randomUUID(),
    titleFr: 'Corrigé',
    titleAr: 'تصحيح',
    descriptionFr:
      'Panier tressé à la main en fibre de palmier, 40 cm de large, idéal pour le marché et le rangement.',
    descriptionAr:
      'سلة مضفورة يدويًا من سعف النخيل بعرض 40 سم، مثالية للسوق وللتخزين في البيت وللهدايا أيضًا وللمطبخ.',
    spec_brand: 'Sans marque',
    spec_model: 'Panier 40 cm',
  };
  const parsed = parseProductValues(values);
  assert.ok(parsed.success);
  assert.equal(parsed.data.revisionOfSubmissionId, values.revisionOfSubmissionId);
  assert.equal(parseProductValues({ ...values, revisionOfSubmissionId: 'bad' }).success, false);
  assert.equal(parseProductValues({ ...values, revisionOfSubmissionId: '' }).success, true);
});
test('publishes only the characteristics the seller filled in', () => {
  const values = {
    ...emptyProductValues,
    requestId: randomUUID(),
    categoryId: randomUUID(),
    titleFr: 'Plateau',
    titleAr: 'صينية',
    descriptionFr:
      'Panier tressé à la main en fibre de palmier, 40 cm de large, idéal pour le marché et le rangement.',
    descriptionAr:
      'سلة مضفورة يدويًا من سعف النخيل بعرض 40 سم، مثالية للسوق وللتخزين في البيت وللهدايا أيضًا وللمطبخ.',
    spec_material: ' Cuivre ',
    spec_brand: ' Atlas ',
    spec_model: 'P-1',
  };
  const parsed = parseProductValues(values);
  assert.ok(parsed.success);
  assert.deepEqual(parsed.data.specs, [
    { key: 'brand', value: 'Atlas' },
    { key: 'model', value: 'P-1' },
    { key: 'material', value: 'Cuivre' },
  ]);
  const issue = (patch: Partial<typeof values>) => {
    const result = parseProductValues({ ...values, ...patch });
    assert.ok(result.success);
    return productProposalIssue(result.data);
  };
  assert.equal(issue({}), null);
  // Brand and model are optional; one 40-character description is enough (owner, 2026-12-11).
  assert.equal(issue({ spec_brand: '  ', spec_model: '' }), null);
  assert.equal(issue({ descriptionAr: 'قصير' }), null);
  assert.equal(issue({ descriptionFr: 'Court', descriptionAr: 'قصير' }), 'DESCRIPTION_TOO_SHORT');
  assert.equal(
    issue({ descriptionFr: 'Court', descriptionAr: 'قصير', helpRequested: 'yes' }),
    null,
  );
  assert.equal(issue({ titleFr: '', titleAr: '' }), 'TITLE_REQUIRED');
  assert.equal(parseProductValues({ ...values, spec_color: 'x'.repeat(121) }).success, false);
  assert.equal(parseProductValues({ ...values, spec_color: 'Rouge\u0007' }).success, false);
});
test('English texts are optional and left out when empty', () => {
  const values = {
    ...emptyProductValues,
    requestId: randomUUID(),
    categoryId: randomUUID(),
    titleFr: 'Plateau',
    titleAr: 'صينية',
    descriptionFr:
      'Panier tressé à la main en fibre de palmier, 40 cm de large, idéal pour le marché et le rangement.',
    descriptionAr:
      'سلة مضفورة يدويًا من سعف النخيل بعرض 40 سم، مثالية للسوق وللتخزين في البيت وللهدايا أيضًا وللمطبخ.',
    spec_brand: 'Sans marque',
    spec_model: 'Panier 40 cm',
  };
  const without = parseProductValues({ ...values, titleEn: '  ' });
  assert.ok(without.success);
  assert.equal(without.data.title.en, undefined);
  const withEnglish = parseProductValues({
    ...values,
    titleEn: ' Tray ',
    descriptionEn: 'Copper.',
  });
  assert.ok(withEnglish.success);
  assert.equal(withEnglish.data.title.en, 'Tray');
  assert.equal(withEnglish.data.description.en, 'Copper.');
  assert.equal(parseProductValues({ ...values, titleEn: 'x'.repeat(501) }).success, false);
});
test('requires a bounded rejection reason and an exact integer version', () => {
  const form = new FormData();
  form.set('decision', 'REJECTED');
  form.set('version', '1');
  assert.equal(parseProductReview(form).success, false);
  form.set('reason', 'Informations à corriger');
  assert.equal(parseProductReview(form).success, true);
  form.set('version', '1e2');
  assert.equal(parseProductReview(form).success, false);
  form.set('version', '1');
  form.set('decision', 'APPROVED');
  assert.equal(parseProductReview(form).success, true);
});
