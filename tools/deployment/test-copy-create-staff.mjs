// Creates the marketplace ADMINISTRATOR account (every staff power, manages the team) on the
// Vercel TEST copy; staff members are then invited from the Seller Center (Équipe Atlas). Database
// address and identity key come from ~/atlas-vercel; the password is read from stdin, never from
// an argument, so it stays out of shell history. Run from the repository root (API built):
//
//   read -rs "PW?Administrator password: " && printf '%s' "$PW" | \
//     node tools/deployment/test-copy-create-staff.mjs you@example.com; unset PW
//
// `--check` only checks that the configuration loads (no account is created).
// The administrator then signs in at https://atlas-dz-vendeur.vercel.app/login and enrolls an
// authenticator app (required for staff).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const secrets = join(homedir(), 'atlas-vercel');
const read = (name) => readFileSync(join(secrets, name), 'utf8').trim();
const env = {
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
const api = resolve(import.meta.dirname, '../../apps/api');

if (process.argv[2] === '--check') {
  const { loadRuntimeConfig } = await import(
    join(api, 'node_modules/@atlas/platform/dist/index.js')
  );
  loadRuntimeConfig(env);
  console.log('Test copy configuration loads.');
} else {
  const child = spawn(process.execPath, ['dist/create-staff.js', process.argv[2] ?? ''], {
    cwd: api,
    env,
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 1));
}
