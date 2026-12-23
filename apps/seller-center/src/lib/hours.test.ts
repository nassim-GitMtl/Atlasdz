import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// fr-DZ writes « 8:35 PM » by default: every time shown must ask for the 24-hour clock.
test('times are on the 24-hour clock', () => {
  const src = new URL('../', import.meta.url);
  const wrong = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) => {
    if (!/\.tsx?$/.test(file) || file.endsWith('.test.ts')) return false;
    const source = readFileSync(new URL(file, src), 'utf8');
    const times = source.match(/timeStyle: '|hour: '2-digit'/g)?.length ?? 0;
    return times > (source.match(/hourCycle: 'h23'/g)?.length ?? 0);
  });
  assert.deepEqual(wrong, []);
});
