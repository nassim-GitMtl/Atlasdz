// The Resend key for account e-mails (address confirmation, password links), run by the owner:
//   node tools/deployment/account-mail-key.mjs
// Asks for the key without showing it, sends one test e-mail, then stores it as the Worker secret
// ACCOUNT_SMTP_URL. The key is never printed, logged or written to a file.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const nodemailer = createRequire(`${root}apps/api/package.json`)('nodemailer');
const FROM = 'Atlas DZ <no-reply@atlasdz.shop>';

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden)
      rl._writeToOutput = (text) => {
        if (text.startsWith(question)) process.stdout.write(question);
      };
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

const key = await ask('Nouvelle clé Resend (rien ne s’affiche) : ', true);
if (!/^re_[A-Za-z0-9_]{10,}$/.test(key)) {
  console.error('Ce n’est pas une clé Resend (elle commence par re_). Rien n’est enregistré.');
  process.exit(1);
}
const to = await ask('Votre adresse e-mail, pour le message d’essai : ');
if (!/^\S+@\S+\.\S+$/.test(to)) {
  console.error('Adresse e-mail non valable. Rien n’est enregistré.');
  process.exit(1);
}
try {
  await nodemailer
    .createTransport({
      host: 'smtp.resend.com',
      port: 465,
      secure: true,
      auth: { user: 'resend', pass: key },
      connectionTimeout: 15_000,
      socketTimeout: 20_000,
    })
    .sendMail({
      from: FROM,
      to,
      subject: 'Atlas DZ — essai Resend',
      text: 'Bonjour,\n\nCet e-mail d’essai est parti par Resend. Tout fonctionne.\n\nAtlas DZ',
    });
} catch (error) {
  // The server's answer never contains the key.
  console.error(
    `Resend a refusé : ${String(error.response ?? error.code ?? 'erreur').slice(0, 200)}`,
  );
  console.error('Vérifiez que atlasdz.shop est « Verified » dans Resend. Rien n’est enregistré.');
  process.exit(1);
}
console.log(`E-mail d’essai envoyé à ${to}. Enregistrement de la clé chez Cloudflare…`);
const put = spawnSync(
  'npx',
  [
    '-y',
    'wrangler@4.176.2',
    'secret',
    'put',
    'ACCOUNT_SMTP_URL',
    '--config',
    `${root}infra/release/cloudflare/api.jsonc`,
  ],
  // Outside the repository: its package.json refuses other Node versions.
  {
    cwd: tmpdir(),
    input: `smtps://resend:${encodeURIComponent(key)}@smtp.resend.com:465`,
    stdio: ['pipe', 'inherit', 'inherit'],
  },
);
if (put.status === 0) console.log('C’est fait.');
process.exitCode = put.status ?? 1;
