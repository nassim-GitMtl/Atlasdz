import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isUrgent, newest } from './admin-home.ts';

test('late orders, reports and escalations are urgent when something waits', () => {
  assert.equal(isUrgent('lateOrders', 2), true);
  assert.equal(isUrgent('reports', 1), true);
  assert.equal(isUrgent('escalations', 1), true);
  assert.equal(isUrgent('lateOrders', 0), false);
  assert.equal(isUrgent('sellers', 5), false);
});

test('the home lists show the newest three', () => {
  const items = [
    { id: 'a', at: '2026-12-20T10:00:00Z' },
    { id: 'b', at: '2026-12-22T10:00:00Z' },
    { id: 'c', at: '2026-12-21T10:00:00Z' },
    { id: 'd', at: '2026-12-19T10:00:00Z' },
  ];
  assert.deepEqual(
    newest(items, (item) => item.at).map((item) => item.id),
    ['b', 'c', 'a'],
  );
});
