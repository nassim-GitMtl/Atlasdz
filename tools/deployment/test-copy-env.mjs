// The Vercel TEST copy's API settings, for operator commands run from this Mac. Database
// address and identity key come from ~/atlas-vercel (never printed).
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const apiDirectory = resolve(import.meta.dirname, '../../apps/api');

export function testCopyEnv() {
  const secrets = join(homedir(), 'atlas-vercel');
  const read = (name) => readFileSync(join(secrets, name), 'utf8').trim();
  return {
    ...process.env,
    NODE_ENV: 'staging',
    SERVICE_NAME: 'atlas-api',
    HOST: '127.0.0.1',
    PORT: '3000',
    LOG_LEVEL: 'warn',
    DATABASE_URL: `postgresql://atlas_app.blybxnrgrwpzayyjpcof:${encodeURIComponent(read('app-password'))}@aws-0-eu-west-3.pooler.supabase.com:6543/postgres`,
    DATABASE_SSL: 'true',
    DATABASE_CA: read('supabase-ca.pem'),
    IDENTITY_SECRET_KEY: read('identity-key'),
    CORS_ALLOWED_ORIGINS: 'https://atlas-dz-shop.vercel.app',
    REQUEST_BODY_LIMIT_BYTES: '1048576',
    ENABLE_ELECTRONIC_PAYMENTS: 'false',
    ENABLE_REAL_PAYOUTS: 'false',
  };
}
