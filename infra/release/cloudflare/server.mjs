import { createServer } from 'node:http';
import handler from './dist/vercel.js';

// Keep database media and authenticated scheduled jobs on the hosted API.
createServer((req, res) => {
  handler(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}).listen(3000, '0.0.0.0');
