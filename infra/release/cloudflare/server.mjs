import { createServer } from 'node:http';
import pg from 'pg';
import { loadRuntimeConfig } from '@atlas/platform';
import handler from './dist/vercel.js';

/**
 * Why the API would not start, for the Worker's log (names and error messages only, never
 * values). Only the Worker reads it: it answers 404 to this path from outside.
 */
async function startupCheck() {
  try {
    loadRuntimeConfig(process.env);
  } catch (error) {
    return `config: ${error instanceof Error ? error.message : String(error)}`;
  }
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : true,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    await client.query('select 1');
    return 'ok';
  } catch (error) {
    return `database: ${error?.code ?? ''} ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    await client.end().catch(() => {});
  }
}

// Keep database media and authenticated scheduled jobs on the hosted API.
createServer((req, res) => {
  if (req.url === '/__startup-check') {
    startupCheck().then((reason) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(reason);
    });
    return;
  }
  handler(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}).listen(3000, '0.0.0.0');
