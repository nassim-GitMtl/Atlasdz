import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pino from 'pino';
import { OutboxDispatcher } from '../src/notifications/outbox-dispatcher.js';

test('nobody is reminded at night, and every reminder runs by day', async () => {
  const dispatcher = new OutboxDispatcher(
    {} as never,
    null,
    pino({ level: 'silent' }),
    {} as never,
  );
  const ran: string[] = [];
  for (const name of ['remind', 'cartReminders', 'lateReturns'] as const)
    dispatcher[name] = () => {
      ran.push(name);
      return Promise.resolve(1);
    };
  // 02:00, 08:59 and 21:00 in Algiers (UTC+1).
  for (const night of ['01:00', '07:59', '20:00'])
    assert.equal(await dispatcher.reminders(new Date(`2026-12-24T${night}:00Z`)), 0, night);
  assert.deepEqual(ran, []);
  assert.equal(await dispatcher.reminders(new Date('2026-12-24T08:00:00Z')), 3);
  assert.deepEqual(ran, ['remind', 'cartReminders', 'lateReturns']);
});

test('production’s tick uses the same entry, never a reminder on its own', () => {
  const tick = readFileSync(new URL('../../src/vercel.ts', import.meta.url), 'utf8');
  assert.match(tick, /dispatcher\.reminders\(\)/);
  assert.doesNotMatch(tick, /dispatcher\.(remind|cartReminders|lateReturns)\(\)/);
});
