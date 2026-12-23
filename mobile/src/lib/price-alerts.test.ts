import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followPrices, syncFavorite, type AccountRequest } from './price-alerts';

function account(lists: { id: string; name: string }[]) {
  const calls: string[] = [];
  const request = (async (path: string, options?: { method?: string; body?: unknown }) => {
    const method = options?.method ?? 'GET';
    calls.push(`${method} ${path}${options?.body ? ` ${JSON.stringify(options.body)}` : ''}`);
    if (method === 'GET') return { items: lists };
    if (path === '/api/v1/wishlists') return { id: 'new', name: 'Favoris' };
    return {};
  }) as AccountRequest;
  return { calls, request };
}

test('« Oui » creates the list once and puts every favorite in it', async () => {
  const { calls, request } = account([{ id: 'a', name: 'Cadeaux' }]);
  await followPrices(request, ['p1', 'p2']);
  assert.deepEqual(calls, [
    'GET /api/v1/wishlists',
    'POST /api/v1/wishlists {"name":"Favoris"}',
    'POST /api/v1/wishlists/new/items {"slugs":["p1","p2"]}',
  ]);
});

test('a later heart uses the same list, a heart taken off leaves it', async () => {
  const { calls, request } = account([{ id: 'f', name: 'Favoris' }]);
  await syncFavorite(request, 'p3', true);
  await syncFavorite(request, 'p3', false);
  assert.deepEqual(
    calls.filter((call) => !call.startsWith('GET')),
    ['POST /api/v1/wishlists/f/items {"slugs":["p3"]}', 'DELETE /api/v1/wishlists/f/items/p3'],
  );
});

test('a refusal is not hidden: nothing is promised', async () => {
  const request = (async () => {
    throw new Error('offline');
  }) as AccountRequest;
  await assert.rejects(followPrices(request, ['p1']));
});
