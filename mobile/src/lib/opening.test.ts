import assert from 'node:assert/strict';
import { test } from 'node:test';

import { endOpening, onOpeningOver, openingOver } from './opening';

test('the opening ends once per launch, and says so to whoever waits for it', () => {
  assert.equal(openingOver(), false);
  let told = 0;
  let late = 0;
  const stop = onOpeningOver(() => (told += 1));
  const stopLate = onOpeningOver(() => (late += 1));
  stopLate();

  endOpening();
  endOpening();

  assert.equal(openingOver(), true);
  assert.equal(told, 1);
  assert.equal(late, 0);
  stop();
});
