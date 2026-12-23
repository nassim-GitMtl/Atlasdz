import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPromoAction,
  moneyToMinor,
  parseOfferValues,
  parseOfferUpdate,
} from './offer-input.ts';

const values = {
  productId: '018f0c12-8c71-7a4b-9f2a-7f56a3e74519',
  price: '12500,25',
  quantity: '12',
  handlingDays: '2',
  deliveryFee: '500',
};
test('offer edits validate version and mutable fields without product or shipping changes', () => {
  const parsed = parseOfferUpdate(values, '12');
  assert.equal(parsed.success, true);
  if (parsed.success)
    assert.deepEqual(parsed.data, {
      expectedVersion: 12,
      priceMinor: 1250025,
      availableQuantity: 12,
      handlingDays: 2,
      promotion: null,
      packs: [],
      sellsUnit: true,
    });
  for (const version of ['0', '-1', '1e2', '2147483647', 'bad'])
    assert.equal(parseOfferUpdate(values, version).success, false);
});

test('DZD conversion preserves fractional centimes exactly and accepts French decimal separators', () => {
  assert.equal(moneyToMinor('0.29'), 29);
  assert.equal(moneyToMinor('12500,25'), 1_250_025);
  assert.equal(moneyToMinor('20000000'), 2_000_000_000);
  const result = parseOfferValues(values);
  assert.equal(result.success, true);
  if (result.success)
    assert.deepEqual(result.data, {
      productId: values.productId,
      priceMinor: 1_250_025,
      availableQuantity: 12,
      handlingDays: 2,
      deliveryFeeMinor: 50000,
      promotion: null,
      packs: [],
      sellsUnit: true,
    });
});

test('a ticked promotion covers whole days in Algiers time and must be complete', () => {
  const promo = {
    ...values,
    promo: 'yes',
    promoPrice: '9900',
    promoStart: '2026-12-01',
    promoEnd: '2026-12-15',
  };
  const parsed = parseOfferUpdate(promo, '3');
  assert.equal(parsed.success, true);
  if (parsed.success)
    assert.deepEqual(parsed.data.promotion, {
      priceMinor: 990000,
      startsAt: '2026-12-01T00:00:00+01:00',
      endsAt: '2026-12-15T23:59:59+01:00',
    });
  assert.equal(parseOfferUpdate({ ...promo, promoEnd: '' }, '3').success, false);
  assert.equal(parseOfferUpdate({ ...promo, promoEnd: '2027-06-01' }, '3').success, false);
});

test('ambiguous, negative, exponent and overprecision amounts are rejected instead of silently rounded', () => {
  for (const value of ['', '-1', 'Infinity', '1e3', '12 500', '12,500', '0.001', '20000000.01']) {
    assert.equal(moneyToMinor(value), undefined, value);
  }
});

test('offers reject zero price, invalid product, excessive stock and fractional preparation days', () => {
  for (const invalid of [
    { price: '0' },
    { productId: 'bad' },
    { quantity: '1000001' },
    { quantity: '1e2' },
    { handlingDays: '1.5' },
    { handlingDays: '31' },
    { deliveryFee: '-0.01' },
  ]) {
    assert.equal(parseOfferValues({ ...values, ...invalid }).success, false);
  }
  assert.equal(
    parseOfferValues({ ...values, quantity: '0', deliveryFee: '0', handlingDays: '0' }).success,
    true,
  );
});

test('pre-order terms are sent only when the box is ticked', () => {
  const base = {
    productId: '70000000-0000-4000-8000-000000000001',
    price: '1500',
    quantity: '5',
    handlingDays: '2',
    deliveryFee: '0',
    preorder: '',
    preorderMin: '20',
    preorderMax: '35',
    preorderOrigin: ' Turquie ',
    preorderDeposit: '30',
  };
  const inStock = parseOfferValues(base);
  assert.ok(inStock.success);
  assert.equal(inStock.data.preorder, undefined);
  const preorder = parseOfferValues({ ...base, preorder: 'yes' });
  assert.ok(preorder.success);
  assert.deepEqual(preorder.data.preorder, {
    minDays: 20,
    maxDays: 35,
    origin: 'Turquie',
    depositPercent: 30,
  });
  // The deposit is required on a pre-order.
  assert.equal(parseOfferValues({ ...base, preorder: 'yes', preorderDeposit: '' }).success, false);
  assert.equal(parseOfferValues({ ...base, preorder: 'yes', preorderMax: '10' }).success, false);
});

test('reads up to 3 packs and the single-piece choice (owner, 2026-12-21)', () => {
  const base = {
    productId: '00000000-0000-4000-8000-000000000001',
    price: '400',
    quantity: '120',
    handlingDays: '2',
    deliveryFee: '0',
  };
  const plain = parseOfferValues(base);
  assert.ok(plain.success);
  assert.deepEqual(plain.data.packs, []);
  assert.equal(plain.data.sellsUnit, true);
  const packs = parseOfferValues({
    ...base,
    packs: 'yes',
    pack1Size: '3',
    pack1Price: '1000',
    pack2Size: '6',
    pack2Price: '1800',
  });
  assert.ok(packs.success);
  assert.deepEqual(packs.data.packs, [
    { size: 3, priceMinor: 100000 },
    { size: 6, priceMinor: 180000 },
  ]);
  assert.equal(packs.data.sellsUnit, false);
  // A half-filled row or the same size twice is refused.
  assert.equal(parseOfferValues({ ...base, packs: 'yes', pack1Size: '3' }).success, false);
  assert.equal(
    parseOfferValues({
      ...base,
      packs: 'yes',
      pack1Size: '3',
      pack1Price: '1000',
      pack2Size: '3',
      pack2Price: '900',
    }).success,
    false,
  );
});

test('applyPromoAction stops or extends a running promotion from the button pressed', () => {
  const running = {
    ...values,
    promo: 'yes',
    promoPrice: '1920',
    promoStart: '2026-12-23',
    promoEnd: '2026-12-30',
  };
  // « Arrêter maintenant »: the offer is saved without a promotion.
  assert.equal(applyPromoAction(running, 'stop').promo, '');
  // « Prolonger d’une semaine »: only the last day changes.
  const longer = applyPromoAction(running, 'extend:2027-01-06');
  assert.equal(longer.promoEnd, '2027-01-06');
  assert.equal(longer.promoPrice, '1920');
  // Any other value (none, or forged) changes nothing.
  assert.equal(applyPromoAction(running, null), running);
  assert.equal(applyPromoAction(running, 'extend:soon'), running);
});
