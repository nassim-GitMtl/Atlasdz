import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DeliveryDestination } from '@atlas/contracts';
import { communeKey, planRates } from '../src/couriers/courier-rates.js';
import {
  ecotrack,
  yalidine,
  type CourierAccount,
  type HttpFetch,
} from '../src/couriers/couriers.js';

const account: CourierAccount = {
  provider: 'yalidine',
  host: 'demo.ecotrack.dz',
  fromWilayaName: 'Alger',
  credentials: { apiId: 'id', token: 'token' },
};
function fake(...answers: { status: number; body?: unknown }[]) {
  const urls: string[] = [];
  const fetcher: HttpFetch = async (url) => {
    urls.push(url);
    const answer = answers.shift() ?? { status: 500 };
    return new Response(answer.body === undefined ? '' : JSON.stringify(answer.body), {
      status: answer.status,
    });
  };
  return { urls, fetcher };
}

describe('Courier prices', () => {
  it('reads Yalidine per commune, records wilayas it does not deliver, stops at its rate limit', async () => {
    const courier = fake(
      {
        status: 200,
        body: {
          has_more: false,
          data: [
            { id: 16, name: 'Alger', is_deliverable: 1 },
            { id: 31, name: 'Oran', is_deliverable: 1 },
            { id: 33, name: 'Illizi', is_deliverable: 0 },
          ],
        },
      },
      {
        status: 200,
        body: {
          per_commune: {
            1601: { commune_name: 'Alger Centre', express_home: 400, express_desk: 300 },
            1630: { commune_name: 'Bordj El Kiffan', express_home: '500', express_stopdesk: 0 },
          },
        },
      },
      { status: 429 },
    );
    const step = await yalidine(courier.fetcher).rates(account, 16, null, Date.now() + 5000);
    assert.deepEqual(step.pending, [31]);
    assert.deepEqual(step.fetched[33], { home: null, desk: null, communes: [] });
    assert.deepEqual(step.fetched[16]?.communes, [
      { name: 'Alger Centre', home: 400, desk: 300 },
      { name: 'Bordj El Kiffan', home: 500, desk: null },
    ]);
    assert.ok(courier.urls[1]?.endsWith('/fees/?from_wilaya_id=16&to_wilaya_id=16'));
  });

  it('reads EcoTrack per wilaya: no stop desk at 0, a missing wilaya is not delivered', async () => {
    const courier = fake({
      status: 200,
      body: {
        livraison: [
          { wilaya_id: 16, tarif: '450', tarif_stopdesk: '300' },
          { wilaya_id: 12, tarif: '900', tarif_stopdesk: '0' },
        ],
      },
    });
    const step = await ecotrack(courier.fetcher).rates({ ...account, provider: 'ecotrack' });
    assert.deepEqual(step.fetched[16], { home: 450, desk: 300, communes: null });
    assert.deepEqual(step.fetched[12], { home: 900, desk: null, communes: null });
    assert.deepEqual(step.fetched[5], { home: null, desk: null, communes: null });
    assert.deepEqual(step.pending, []);
    assert.equal(courier.urls[0], 'https://demo.ecotrack.dz/api/v1/get/fees');
  });

  it('matches commune names without accents, case or punctuation', () => {
    assert.equal(communeKey('Aïn El-Turk'), communeKey('AIN EL TURK'));
    assert.equal(communeKey("Sidi M'Hamed"), communeKey("SIDI M'HAMED"));
    assert.equal(communeKey('Oulad Fayet'), communeKey('OULED FAYET'));
    assert.notEqual(communeKey('Bordj El Kiffan'), communeKey('Bordj El Bahri'));
  });

  it('plans wilaya prices, own commune prices and switched-off communes', () => {
    const wilaya = (code: string) => ({ id: `w-${code}`, code, name: { fr: code, ar: code } });
    const commune = (code: string, fr: string, parent: string) =>
      ({
        id: `c-${code}`,
        code,
        name: { fr, ar: fr },
        kind: 'COMMUNE',
        dataClass: 'reference',
        wilaya: wilaya(parent),
      }) as unknown as DeliveryDestination;
    const destinations = [
      commune('ons2021-1601', 'ALGER CENTRE', '16'),
      commune('ons2021-1621', 'BAB EZZOUAR', '16'),
      commune('ons2021-1630', 'BORDJ EL KIFFAN', '16'),
      commune('ons2021-1602', "SIDI M'HAMED", '16'),
      // A commune of a 2026 wilaya keeps its former wilaya in its code (03 for Aflou).
      commune('ons2021-0310', 'GUELTAT SIDI SAAD', '59'),
    ];
    const perCommune = planRates(destinations, {
      16: {
        home: null,
        desk: null,
        communes: [
          { name: 'Alger Centre', home: 400, desk: 300 },
          { name: 'Bab Ezzouar', home: 400, desk: 300 },
          { name: 'Bordj El Kiffan', home: 500, desk: null },
        ],
      },
      3: {
        home: null,
        desk: null,
        communes: [{ name: 'Gueltat Sidi Saad', home: null, desk: null }],
      },
    });
    assert.deepEqual(perCommune.wilayas, [
      { destinationId: 'w-16', code: '16', enabled: true, feeMinor: 40000, deskMinor: 30000 },
      { destinationId: 'w-59', code: '59', enabled: false, feeMinor: 0, deskMinor: null },
    ]);
    const planned = new Map(perCommune.communes.map((c) => [c.destinationId, c]));
    assert.equal(planned.get('c-ons2021-1601')?.useWilayaRate, true);
    assert.deepEqual(planned.get('c-ons2021-1630'), {
      destinationId: 'c-ons2021-1630',
      enabled: true,
      feeMinor: 50000,
      useWilayaRate: false,
    });
    assert.equal(planned.get('c-ons2021-1602')?.enabled, false);
    assert.deepEqual(perCommune.unmatched, [
      { destinationId: 'c-ons2021-1602', name: "SIDI M'HAMED" },
    ]);
    // Its wilaya is off: the commune follows it rather than holding a row of its own.
    assert.equal(planned.get('c-ons2021-0310')?.enabled, false);
    assert.equal(planned.get('c-ons2021-0310')?.useWilayaRate, true);
    // Wilaya-level prices (EcoTrack): every commune follows; the 2026 wilaya uses its former one.
    const perWilaya = planRates(destinations, {
      16: { home: 450, desk: null, communes: null },
      3: { home: 700, desk: 500, communes: null },
    });
    assert.deepEqual(
      perWilaya.wilayas.map((w) => [w.code, w.enabled, w.feeMinor, w.deskMinor]),
      [
        ['16', true, 45000, null],
        ['59', true, 70000, 50000],
      ],
    );
    assert.ok(perWilaya.communes.every((c) => c.useWilayaRate && c.enabled));
    assert.equal(perWilaya.summary.unmatched, 0);
  });
});
