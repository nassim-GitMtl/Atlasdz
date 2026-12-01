import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

import { ExpoPushTransport, pushNotifierFromEnv } from '../src/notifications/push.js';

describe('Expo push transport', () => {
  const requests: { headers: IncomingMessage['headers']; body: unknown }[] = [];
  let reply: { status: number; body: unknown } = { status: 200, body: {} };
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    request.on('end', () => {
      requests.push({ headers: request.headers, body: JSON.parse(raw) });
      response.writeHead(reply.status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(reply.body));
    });
  });
  let url = '';
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/push/send`;
  });
  after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const message = (to: string) => ({
    to,
    title: 'Nouvelle commande',
    body: 'Commande de 1 200,00 DA',
    data: { path: '/seller/order/1' },
  });

  it('sends each message with the token and maps tickets (gone phones apart)', async () => {
    reply = {
      status: 200,
      body: {
        data: [
          { status: 'ok', id: 'a' },
          { status: 'error', details: { error: 'DeviceNotRegistered' } },
          { status: 'error', details: { error: 'MessageRateExceeded' } },
        ],
      },
    };
    const results = await new ExpoPushTransport(url, 'expo-token').send([
      message('ExponentPushToken[aaaaaaaaaa]'),
      message('ExponentPushToken[bbbbbbbbbb]'),
      message('ExponentPushToken[cccccccccc]'),
    ]);
    assert.deepEqual(results, ['ok', 'gone', 'failed']);
    const sent = requests.at(-1);
    assert.equal(sent?.headers['authorization'], 'Bearer expo-token');
    assert.deepEqual((sent?.body as unknown[])[0], {
      ...message('ExponentPushToken[aaaaaaaaaa]'),
      sound: 'default',
    });
  });

  it('sends 100 messages per request and has no access token unless configured', async () => {
    reply = { status: 200, body: { data: Array.from({ length: 100 }, () => ({ status: 'ok' })) } };
    const before = requests.length;
    const results = await new ExpoPushTransport(url, null).send(
      Array.from({ length: 150 }, (_, index) => message(`ExponentPushToken[device${index}xx]`)),
    );
    assert.equal(requests.length - before, 2);
    assert.equal((requests.at(-1)?.body as unknown[]).length, 50);
    assert.equal(requests.at(-1)?.headers['authorization'], undefined);
    assert.equal(results.filter((result) => result === 'ok').length, 150);
  });

  it('counts a message without a ticket as failed, never sent', async () => {
    reply = { status: 200, body: { data: [] } };
    assert.deepEqual(
      await new ExpoPushTransport(url, null).send([message('ExponentPushToken[aaaaaaaaaa]')]),
      ['failed'],
    );
  });

  it('throws when the push service refuses the request', async () => {
    reply = { status: 503, body: {} };
    await assert.rejects(
      new ExpoPushTransport(url, null).send([message('ExponentPushToken[aaaaaaaaaa]')]),
    );
  });

  it('is off unless PUSH_GATEWAY_URL is set', () => {
    const pool = {} as never;
    const logger = {} as never;
    assert.equal(pushNotifierFromEnv(pool, logger, {}), null);
    assert.notEqual(pushNotifierFromEnv(pool, logger, { PUSH_GATEWAY_URL: url }), null);
  });
});
