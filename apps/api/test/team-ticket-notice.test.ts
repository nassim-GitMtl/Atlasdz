import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Logger } from 'pino';
import type { SharedDatabasePool } from '../src/shared-database-pool.js';
import { teamTicketsFactory } from '../src/support/team-tickets.js';

test('a failed customer notice after a team reply is logged, and the reply still succeeds', async () => {
  const database = {
    pool: {
      query: async (sql: string) => {
        if (sql.startsWith('SELECT seller_id'))
          return { rows: [{ seller_id: null, customer_id: 'c1', subject: 'Ma commande' }] };
        throw new Error('inbox down');
      },
    },
  } as unknown as SharedDatabasePool;
  const warnings: unknown[] = [];
  const logger = { warn: (fields: unknown) => warnings.push(fields) } as unknown as Logger;
  const tickets = teamTicketsFactory(database, null, null, logger);
  await tickets['tellShop']({ kind: 'STAFF', userId: 's1' } as never, 't1');
  assert.deepEqual(warnings, [{ code: 'INBOX_WRITE_FAILED', ticket: 't1' }]);
});
