import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activeSeason, algiersDate, FENNOU, parseFennouConfig } from './fennou.ts';

const config = parseFennouConfig({
  enabled: true,
  seasonal: 'auto',
  seasons: [
    { id: 'ramadan', from: '2027-02-08', to: '2027-03-09' },
    { id: 'eid', from: '2027-03-09', to: '2027-03-11' },
    { id: 'independence-day', every: '07-05' },
    { id: 'match-day', dates: ['2027-01-15'] },
  ],
});

test('the day is counted in Algiers time', () => {
  assert.equal(algiersDate(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.equal(algiersDate(new Date('2027-07-04T22:59:00Z')), '2027-07-04');
});

test('a season is active only inside its window, in Algiers time', () => {
  assert.equal(activeSeason(config, new Date('2027-07-04T23:30:00Z')), 'independence-day');
  assert.equal(activeSeason(config, new Date('2028-07-05T12:00:00Z')), 'independence-day');
  assert.equal(activeSeason(config, new Date('2027-02-08T00:30:00Z')), 'ramadan');
  assert.equal(activeSeason(config, new Date('2027-01-15T10:00:00Z')), 'match-day');
  assert.equal(activeSeason(config, new Date('2027-03-12T10:00:00Z')), null);
});

test('never two seasons at once: the first listed wins', () => {
  assert.equal(activeSeason(config, new Date('2027-03-09T10:00:00Z')), 'ramadan');
});

test('manual switch: off, forced season, or the whole mascot off', () => {
  const day = new Date('2027-07-05T10:00:00Z');
  assert.equal(activeSeason({ ...config, seasonal: 'off' }, day), null);
  assert.equal(activeSeason({ ...config, seasonal: 'eid' }, day), 'eid');
  assert.equal(activeSeason({ ...config, enabled: false }, day), null);
});

test('a broken config falls back to the standard mascot, with nothing invented', () => {
  assert.deepEqual(parseFennouConfig('nope'), { enabled: true, seasonal: 'auto', seasons: [] });
  const parsed = parseFennouConfig({
    enabled: false,
    seasonal: 'christmas',
    seasons: [
      { id: 'ramadan', from: '', to: '' },
      { id: 'unknown', every: '01-01' },
      { id: 'eid', from: '2027-03-11', to: '2027-03-09' },
    ],
  });
  assert.deepEqual(parsed, { enabled: false, seasonal: 'auto', seasons: [] });
});

test('every animation has its size and length', () => {
  assert.equal(Object.keys(FENNOU).length, 17);
  for (const asset of Object.values(FENNOU)) assert.ok(asset.width > 0 && asset.ms > 0);
});
