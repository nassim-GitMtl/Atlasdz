import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MYSELF, OTHER, companyName, draftOf, shipChoices, shipmentOf } from './ship.ts';

const draft = {
  pick: 'ZR Express',
  other: '',
  tracking: 'ZR-123 456',
  orderId: '9b7c43e6-0000-4000-8000-000000000000',
  shopLabel: 'Livraison par la boutique',
};

test('a company needs its tracking number', () => {
  assert.deepEqual(shipmentOf(draft), { carrier: 'ZR Express', trackingReference: 'ZR-123456' });
  assert.equal(shipmentOf({ ...draft, pick: '' }), 'PICK');
  assert.equal(shipmentOf({ ...draft, tracking: '' }), 'TRACKING');
  assert.equal(shipmentOf({ ...draft, tracking: 'n°12' }), 'TRACKING');
});

test('a shop that ships itself adds nothing', () => {
  assert.deepEqual(shipmentOf({ ...draft, pick: MYSELF, tracking: '' }), {
    carrier: 'Livraison par la boutique',
    trackingReference: '9B7C43E6',
  });
});

test('another carrier needs a name; its number is optional', () => {
  const other = { ...draft, pick: OTHER, tracking: '' };
  assert.equal(shipmentOf(other), 'NAME');
  assert.deepEqual(shipmentOf({ ...other, other: 'Karim taxi' }), {
    carrier: 'Karim taxi',
    trackingReference: '9B7C43E6',
  });
  assert.equal(shipmentOf({ ...other, other: 'Karim taxi', tracking: 'x' }), 'TRACKING');
});

test('the company chosen for the order is ready', () => {
  assert.equal(shipChoices(null).pick, '');
  assert.equal(shipChoices('yalidine').pick, 'Yalidine');
  const own = shipChoices('EcoTrack (rapid.ecotrack.dz)');
  assert.equal(own.pick, 'EcoTrack rapid.ecotrack.dz');
  assert.equal(own.companies[0], own.pick);
  assert.equal(companyName('Atlas DZ · Yalidine'), 'Atlas DZ Yalidine');
});

test('« Modifier le suivi » starts from what the parcel says', () => {
  const id = draft.orderId;
  const now = (carrier: string, trackingReference: string) =>
    draftOf(id, { carrier, trackingReference });
  assert.deepEqual(now('Shop delivery', '9B7C43E6'), { pick: MYSELF, other: '', tracking: '' });
  assert.deepEqual(now('yalidine', 'YAL-1'), { pick: 'Yalidine', other: '', tracking: 'YAL-1' });
  assert.deepEqual(now('yaledin', '9B7C43E6'), { pick: OTHER, other: 'yaledin', tracking: '' });
});
