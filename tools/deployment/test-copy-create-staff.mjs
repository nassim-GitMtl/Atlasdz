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
import { join } from 'node:path';

import { apiDirectory as api, testCopyEnv } from './test-copy-env.mjs';

const env = testCopyEnv();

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
