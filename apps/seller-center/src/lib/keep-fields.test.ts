import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// React empties a form after its action: a list driven by the page's state (value={…}) then
// shows, and sends, its first option instead. Such forms must send through keepFields.
const dir = new URL('../components/', import.meta.url);
/** Forms rebuilt after a success (key), or lists whose form is safe to reset. */
const SAFE = new Set(['coupon-forms.tsx', 'wishlist-forms.tsx']);

test('forms with a list kept in state are not reset by React', () => {
  const broken = readdirSync(dir).filter((file) => {
    if (!file.endsWith('.tsx') || SAFE.has(file)) return false;
    const source = readFileSync(new URL(file, dir), 'utf8');
    const listInState = [...source.matchAll(/<select\b((?:=>|[^>])*)>/g)].some((m) =>
      /\bvalue=\{|\{\.\.\.field\(/.test(m[1] ?? ''),
    );
    return listInState && source.includes('useActionState') && !source.includes('keepFields(');
  });
  assert.deepEqual(broken, []);
});
