// Sets a new password for an account on the Vercel TEST copy (it has no email service, so
// "forgot password" links cannot be delivered). Goes through the app's own reset: password
// rules apply, a lockout is cleared and every open session of the account is signed out.
// The new password is read from stdin, never from an argument. Run from the repository root
// (API built):
//
//   read -rs "PW?New password: " && printf '%s' "$PW" | \
//     node tools/deployment/test-copy-reset-password.mjs you@example.com; unset PW
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { apiDirectory as api, testCopyEnv } from './test-copy-env.mjs';

const { loadRuntimeConfig } = await import(join(api, 'node_modules/@atlas/platform/dist/index.js'));
const { PasswordIdentityRepository, normalizeEmail } = await import(
  join(api, 'dist/identity/password/password-identity.js')
);
const { passwordPolicyViolation } = await import(
  join(api, 'dist/identity/password/credential-crypto.js')
);
const pg = createRequire(join(api, 'package.json'))('pg');

const email = normalizeEmail(process.argv[2] ?? '');
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  process.stderr.write(
    'Usage: node test-copy-reset-password.mjs <email>  (new password on stdin)\n',
  );
  process.exit(2);
}
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const password = Buffer.concat(chunks)
  .toString('utf8')
  .replace(/\r?\n$/, '');
const violation = passwordPolicyViolation(password, email);
if (violation !== null) {
  process.stderr.write(`Password rejected: ${violation}\n`);
  process.exit(2);
}
const config = loadRuntimeConfig(testCopyEnv());
const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: { rejectUnauthorized: true, ...(config.databaseCa ? { ca: config.databaseCa } : {}) },
  max: 1,
});
try {
  const identity = new PasswordIdentityRepository(pool, config.identitySecretKey);
  const context = { correlationId: randomUUID() };
  const reset = await identity.requestPasswordReset(email, context);
  const outcome =
    reset === null ? 'INVALID' : await identity.resetPassword(reset.token, password, context);
  process.stdout.write(
    outcome === 'RESET'
      ? `New password set for ${email}. Every open session of this account was signed out.\n`
      : `No active account for ${email}: nothing changed.\n`,
  );
  process.exitCode = outcome === 'RESET' ? 0 : 1;
} finally {
  await pool.end();
}
