import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// On phones these tables become cards (admin.css): each value needs its column's name.
test('admin lists name every value for the phone cards', () => {
  for (const [page, labels] of [
    ['sellers', 6],
    ['staff', 3],
    ['categories', 5],
    ['orders', 5],
    ['customers', 2],
  ] as const) {
    const source = readFileSync(new URL(`../app/admin/${page}/page.tsx`, import.meta.url), 'utf8');
    assert.match(source, /className="data-table data-table--stack"/, page);
    assert.equal(source.match(/data-label=/g)?.length, labels, page);
  }
});
