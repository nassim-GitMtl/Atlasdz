import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { activeSeason, algiersDate, FENNOU, parseFennouConfig } from './fennou.ts';

/** The site's animation files. */
const FILES = fileURLToPath(new URL('../../public/fennou/', import.meta.url));

/** Size, length and loop count, read from the WebP file's own header (VP8X, ANIM, ANMF chunks). */
function readWebp(file: string) {
  const bytes = readFileSync(file);
  const found = { width: 0, height: 0, ms: 0, loops: false };
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'VP8X') {
      found.width = 1 + bytes.readUIntLE(at + 12, 3);
      found.height = 1 + bytes.readUIntLE(at + 15, 3);
    }
    if (id === 'ANIM') found.loops = bytes.readUInt16LE(at + 12) === 0;
    if (id === 'ANMF') found.ms += bytes.readUIntLE(at + 20, 3);
    at += 8 + size + (size & 1);
  }
  return found;
}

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

test('every animation file matches its line in the table', () => {
  for (const [name, asset] of Object.entries(FENNOU)) {
    assert.deepEqual(readWebp(join(FILES, `${name}.webp`)), asset, name);
  }
});
