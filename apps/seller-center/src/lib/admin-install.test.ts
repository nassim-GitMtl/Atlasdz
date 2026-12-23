import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const pub = new URL('../../public/', import.meta.url);

test('« atlas admin » installs apart from the seller app and opens the admin', () => {
  const manifest = JSON.parse(readFileSync(new URL('admin.webmanifest', pub), 'utf8'));
  assert.equal(manifest.short_name, 'atlas admin');
  assert.equal(manifest.id, '/admin');
  assert.equal(manifest.start_url, '/admin');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok(existsSync(new URL(`.${icon.src}`, pub)), icon.src);
});

test('the admin pages point to it, with their own name and iPhone icon', () => {
  const layout = readFileSync(new URL('../app/admin/layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /manifest: '\/admin\.webmanifest'/);
  assert.match(layout, /title: 'atlas admin'/);
  assert.match(layout, /\/icons\/admin-180\.png/);
});
