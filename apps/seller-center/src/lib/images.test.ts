import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('..', import.meta.url));
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });

// Owner, 2026-12-23: « lazy load every image below the fold ». A plain <img> says how it loads:
// lazy in lists and below the fold, eager only for what shows first.
test('every plain <img> says whether it loads lazily', () => {
  const unsaid = sources(src).flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    return [...text.matchAll(/<img\b/g)].flatMap((match) => {
      const tag = text.slice(match.index, text.indexOf('/>', match.index));
      if (/\bloading=/.test(tag)) return [];
      return [`${relative(src, file)}:${text.slice(0, match.index).split('\n').length}`];
    });
  });
  assert.deepEqual(unsaid, []);
});
