import assert from 'node:assert/strict';
import test from 'node:test';
import { periodicScan } from '../src/notifications/periodic-scan.js';

test('overlapping ticks skip an active scan and failures do not delay retries', async () => {
  let clock = 0;
  let calls = 0;
  const run = periodicScan(
    async () => {
      if (++calls === 1) throw new Error('temporary outage');
      return 3;
    },
    300_000,
    () => clock,
  );
  await assert.rejects(run(), /temporary outage/);
  assert.deepEqual(await Promise.all([run(), run()]), [3, 0]);
  for (clock = 60_000; clock < 300_000; clock += 60_000) assert.equal(await run(), 0);
  assert.equal(await run(), 3);
  assert.equal(calls, 3);
});
