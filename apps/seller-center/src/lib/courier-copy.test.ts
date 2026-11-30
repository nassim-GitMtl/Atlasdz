import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carrierName, courierLabel, courierProblem, ecotrackHost } from './courier-copy.ts';

test('an EcoTrack courier can be typed as its subdomain or its full host', () => {
  assert.equal(ecotrackHost('dhd'), 'dhd.ecotrack.dz');
  assert.equal(ecotrackHost(' DHD.EcoTrack.dz '), 'dhd.ecotrack.dz');
});

test('the carrier name fits the shipment rules and names the EcoTrack courier', () => {
  const allowed = /^[\p{L}\p{N} ._-]+$/u;
  for (const name of [carrierName('yalidine', null), carrierName('ecotrack', 'dhd.ecotrack.dz')])
    assert.match(name, allowed);
  assert.equal(carrierName('ecotrack', 'dhd.ecotrack.dz'), 'DHD');
  assert.equal(courierLabel('ecotrack', 'dhd.ecotrack.dz'), 'DHD (EcoTrack)');
  assert.equal(courierLabel('yalidine', null), 'Yalidine');
});

test('courier refusals have their own explanation in each language', () => {
  for (const locale of ['fr', 'ar', 'en'] as const) {
    assert.ok(courierProblem('COURIER_REFUSED', locale));
    assert.ok(courierProblem('COURIER_REJECTED', locale));
  }
  assert.equal(courierProblem(undefined, 'fr'), null);
});
