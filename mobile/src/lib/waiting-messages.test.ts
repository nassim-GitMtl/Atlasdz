import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWaiting, messageState, waitingPath, type WaitingMessage } from './waiting-messages';

const item: WaitingMessage = {
  kind: 'SHOP',
  threadId: 't1',
  sellerOrderId: null,
  name: 'Client AB12',
  body: 'Bonjour',
  at: '2026-12-23T10:00:00.000Z',
};
const serve =
  (answers: Record<string, unknown>) =>
  async <T>(path: string): Promise<T> => {
    if (!(path in answers)) throw new Error('404');
    return answers[path] as T;
  };

test('the conversations to answer come from the API', async () => {
  const list = await loadWaiting(
    serve({ '/api/v1/seller/messages/waiting': { count: 1, items: [item] } }),
  );
  assert.deepEqual(list, { count: 1, items: [item] });
});

test('an older API falls back to the unread counts, one of the two is enough', async () => {
  assert.deepEqual(await loadWaiting(serve({ '/api/v1/messages': { unread: 2 } })), {
    count: 2,
    items: null,
  });
  await assert.rejects(loadWaiting(serve({})));
});

test('a conversation waits, was answered, or was closed', () => {
  assert.equal(messageState([item], 't1', false), 'toAnswer');
  assert.equal(messageState([item], 't2', true), 'answered');
  assert.equal(messageState([item], 't2', false), 'settled');
  // Closed after the shop's answer (owner, 2026-12-24).
  assert.equal(messageState([item], 't2', true, ['t2']), 'settled');
  assert.equal(messageState(null, 't1', false), null);
});

test('each kind opens its own conversation', () => {
  assert.equal(waitingPath(item), '/messages/chat?thread=t1');
  assert.equal(waitingPath({ ...item, kind: 'ORDER', sellerOrderId: 'o1' }), '/messages/o1');
});
