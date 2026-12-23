import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DeliveryDestination } from '@atlas/contracts';
import { coveredDestinations } from '../src/index.js';

const DATASET = '00000000-0000-4000-8000-0000000000d1';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const wilaya = (n: number, code: string): DeliveryDestination => ({
  id: id(n),
  datasetVersionId: DATASET,
  code,
  name: { fr: `Wilaya ${code}`, ar: `ولاية ${code}` },
  dataClass: 'reference',
  kind: 'WILAYA',
});
const commune = (n: number, parent: DeliveryDestination): DeliveryDestination => ({
  id: id(n),
  datasetVersionId: DATASET,
  code: String(n),
  name: { fr: `Commune ${n}`, ar: `بلدية ${n}` },
  dataClass: 'reference',
  kind: 'COMMUNE',
  wilaya: { id: parent.id, code: parent.code, name: parent.name },
});
const rate = (destination: DeliveryDestination, enabled: boolean, useWilayaRate = false) => ({
  destination,
  enabled,
  useWilayaRate,
});

describe('delivery coverage (the checkout rule)', () => {
  const algiers = wilaya(1, '16');
  const oran = wilaya(2, '31');
  const own = commune(11, algiers);
  const off = commune(12, algiers);
  const follows = commune(13, algiers);
  const followsOff = commune(21, oran);
  const noOwnRate = commune(14, algiers);
  const followsNothing = commune(15, wilaya(3, '09'));

  it('covers a commune by its own rate, or by its wilaya only when the shop chose to follow it', () => {
    const rates = [
      rate(own, true),
      rate(off, false),
      // Following the wilaya: the commune's own switch does not count, the wilaya's does.
      rate(follows, false, true),
      rate(algiers, true),
      rate(followsOff, true, true),
      rate(oran, false),
      rate(followsNothing, true, true),
    ];
    assert.deepEqual(
      coveredDestinations([own, off, follows, followsOff, noOwnRate, followsNothing], rates),
      [own.id, follows.id],
    );
  });

  it('never covers a commune through its wilaya without the shop’s choice', () => {
    assert.deepEqual(coveredDestinations([noOwnRate], [rate(algiers, true)]), []);
  });

  it('keeps the first rate when one place is listed twice, as checkout does', () => {
    assert.deepEqual(coveredDestinations([own], [rate(own, true), rate(own, false)]), [own.id]);
  });
});
