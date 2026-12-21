import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deliverNotificationChannels } from '../src/notifications/delivery-channels.js';

test('a failed email does not block push or WhatsApp, and retries skip recorded successes', async () => {
  const completed: Record<string, boolean> = {};
  const calls = { email: 0, push: 0, whatsapp: 0 };
  const channels = {
    email: async () => {
      if (++calls.email === 1) throw new Error('SMTP unavailable');
    },
    push: async () => {
      calls.push += 1;
    },
    whatsapp: async () => {
      calls.whatsapp += 1;
    },
  };
  const save = async (channel: string) => {
    completed[channel] = true;
  };
  await assert.rejects(deliverNotificationChannels(channels, completed, save));
  assert.deepEqual(calls, { email: 1, push: 1, whatsapp: 1 });
  assert.deepEqual(completed, { push: true, whatsapp: true });
  await deliverNotificationChannels(channels, completed, save);
  assert.deepEqual(calls, { email: 2, push: 1, whatsapp: 1 });
});

test('an unavailable provider cannot make other channels wait before starting', async () => {
  let rejectEmail: ((error: Error) => void) | undefined;
  const email = new Promise<void>((_resolve, reject) => {
    rejectEmail = reject;
  });
  let pushed = false;
  const delivery = deliverNotificationChannels(
    {
      email: () => email,
      push: async () => {
        pushed = true;
      },
    },
    {},
    async () => {},
  );
  assert.equal(pushed, true);
  rejectEmail?.(new Error('timeout'));
  await assert.rejects(delivery);
});
