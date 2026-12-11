/**
 * Operator command: create a marketplace administrator account (every staff power, and the
 * staff team: administrators invite staff members from the Seller Center).
 *   echo -n 'the password' | node dist/create-staff.js admin@example.dz
 * The password is read from stdin so it never appears in shell history or `ps`.
 * The administrator enrolls an authenticator app on first sign-in.
 */
import { loadRuntimeConfig } from '@atlas/platform';
import { Pool } from 'pg';

import { passwordPolicyViolation } from './identity/password/credential-crypto.js';
import {
  normalizeEmail,
  PasswordIdentityRepository,
} from './identity/password/password-identity.js';

const email = normalizeEmail(process.argv[2] ?? '');
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  process.stderr.write('Usage: node dist/create-staff.js <email>  (password on stdin)\n');
  process.exit(2);
}
const chunks: Buffer[] = [];
for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
const password = Buffer.concat(chunks)
  .toString('utf8')
  .replace(/\r?\n$/, '');
const violation = passwordPolicyViolation(password, email, true);
if (violation !== null) {
  process.stderr.write(`Password rejected: ${violation}\n`);
  process.exit(2);
}

const config = loadRuntimeConfig(process.env);
const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl
    ? { rejectUnauthorized: true, ...(config.databaseCa ? { ca: config.databaseCa } : {}) }
    : false,
  max: 1,
});
try {
  const identity = new PasswordIdentityRepository(pool, config.identitySecretKey);
  const result = await identity.createStaff(email, password);
  if (result.status === 'CREATED') {
    process.stdout.write(
      `Administrator account created for ${email}. Sign in to Seller Center to enroll an authenticator.\n`,
    );
  } else {
    // An existing account (shop or seller) becomes an administrator too, with its own password.
    const granted = await identity.grantAdministrator(email, password);
    process.stdout.write(
      granted === 'GRANTED'
        ? `The existing account ${email} is now also an administrator. Sign in to Seller Center and choose Administration.\n`
        : granted === 'ALREADY'
          ? `${email} is already an administrator.\n`
          : `An account exists for ${email} but this is not its password: nothing changed.\n`,
    );
    process.exitCode = granted === 'GRANTED' || granted === 'ALREADY' ? 0 : 1;
  }
} finally {
  await pool.end();
}
