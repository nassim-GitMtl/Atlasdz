import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keyboardCover, scrollToField } from './keyboard-space';

test('the page gives up exactly what the keyboard covers', () => {
  // Page ending at the bottom of the screen, then one ending above a 60 px tab bar.
  assert.equal(keyboardCover(800, 500), 300);
  assert.equal(keyboardCover(740, 500), 240);
});

test('a page that ends above the keyboard keeps its size', () => {
  assert.equal(keyboardCover(480, 500), 0);
});

test('a field under the keyboard scrolls up, with room for the button after it', () => {
  // Visible part 100–500; the field ends at 600: 100 px hidden + 76 px of room.
  assert.equal(scrollToField({ top: 550, bottom: 600 }, { top: 100, bottom: 500 }, 40), 216);
});

test('a field already in view does not move', () => {
  assert.equal(scrollToField({ top: 200, bottom: 250 }, { top: 100, bottom: 500 }, 40), null);
});

test('a field above the visible part comes back down, never past the start', () => {
  assert.equal(scrollToField({ top: 60, bottom: 110 }, { top: 100, bottom: 500 }, 200), 148);
  assert.equal(scrollToField({ top: 60, bottom: 110 }, { top: 100, bottom: 500 }, 10), 0);
});

test('a field taller than the visible part shows its top', () => {
  assert.equal(scrollToField({ top: 300, bottom: 900 }, { top: 100, bottom: 500 }, 0), 188);
});
