import assert from 'node:assert/strict';
import { test } from 'node:test';

import { courierLine } from './courier-status';
import { strings } from './strings';

const reading = { provider: 'yalidine', readAt: '2026-11-29T18:30:00.000Z' } as const;

test('the courier stage is shown in the app language', () => {
  const line = courierLine(
    { ...reading, stage: 'OUT_FOR_DELIVERY', status: 'Sorti en livraison' },
    strings.ar,
    'ar',
  );
  assert.match(line, /قيد التوصيل/);
  assert.doesNotMatch(line, /\{/);
});

test('an unknown courier wording is shown as the courier wrote it', () => {
  const line = courierLine(
    { ...reading, stage: 'OTHER', status: 'En attente du client' },
    strings.en,
    'en',
  );
  assert.match(line, /En attente du client/);
});
