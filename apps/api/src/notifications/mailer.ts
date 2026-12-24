import { isPlaceholderEmail } from '@atlas/contracts';
import type { RuntimeConfig } from '@atlas/platform';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import { LOGO_CID, mailHtml } from './mail-html.js';
import { MAIL_LOGO } from './mail-logo.js';

export const MAILER = Symbol('atlas.mailer');

export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  /** Address confirmation and forgotten password: Resend and the Atlas DZ look. */
  readonly account?: true;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** SMTP delivery via any provider (Brevo, Mailjet, OVH, SES SMTP, Gmail Workspace…). */
export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  public constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    const url = new URL(smtpUrl);
    this.transport = nodemailer.createTransport({
      host: url.hostname,
      port: Number(url.port || (url.protocol === 'smtps:' ? 465 : 587)),
      secure: url.protocol === 'smtps:',
      requireTLS: url.protocol === 'smtp:',
      auth: url.username
        ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) }
        : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  public async send(message: MailMessage): Promise<void> {
    const { to, subject, text, account } = message;
    await this.transport.sendMail({
      from: this.from,
      to,
      subject,
      // The plain text stays: some readers show only it, and it helps the message arrive.
      text,
      // The Atlas DZ look, for these two e-mails only for now (owner, 2026-12-24).
      ...(account && {
        html: mailHtml(message),
        attachments: [
          {
            filename: 'atlas-dz.png',
            content: MAIL_LOGO,
            cid: LOGO_CID,
            contentDisposition: 'inline' as const,
          },
        ],
      }),
    });
  }
}

/** LOCAL/TEST: write the message to the log instead of sending it. */
export class LogMailer implements Mailer {
  public readonly sent: MailMessage[] = [];
  public constructor(private readonly logger?: Logger) {}
  public async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    this.logger?.info({ mail: message }, 'LOCAL mail (not sent)');
  }
}

/** Release without SMTP configured: never leak message bodies (they contain reset links). */
export class UnconfiguredMailer implements Mailer {
  public constructor(private readonly logger: Logger) {}
  public async send(): Promise<void> {
    this.logger.error({ code: 'MAIL_NOT_CONFIGURED' }, 'SMTP_URL is not set; email was not sent');
  }
}

/**
 * Account e-mails go through their own provider (Resend, owner 2026-12-24), the others through the
 * usual one. When it refuses (daily limit, outage) the usual one takes over: nobody stays locked
 * out of an account.
 */
export class AccountMailer implements Mailer {
  public constructor(
    private readonly account: Mailer,
    private readonly usual: Mailer,
    private readonly logger: Logger,
  ) {}
  public async send(message: MailMessage): Promise<void> {
    if (!message.account) return this.usual.send(message);
    try {
      await this.account.send(message);
    } catch {
      this.logger.warn({ code: 'ACCOUNT_MAIL_FALLBACK' }, 'account e-mail sent the usual way');
      await this.usual.send(message);
    }
  }
}

/** MAIL_SCOPE=account: every other e-mail is left out, and the log says so. */
export class AccountOnlyMailer implements Mailer {
  public constructor(
    private readonly inner: Mailer,
    private readonly logger: Logger,
  ) {}
  public async send(message: MailMessage): Promise<void> {
    if (message.account) return this.inner.send(message);
    this.logger.info({ code: 'MAIL_OUT_OF_SCOPE' }, 'only account e-mails are on; not sent');
  }
}

export function createMailer(config: RuntimeConfig, logger: Logger): Mailer {
  if (config.smtpUrl !== null) {
    const usual = new SmtpMailer(config.smtpUrl, config.mailFrom);
    const mailer =
      config.accountSmtpUrl === null
        ? usual
        : new AccountMailer(new SmtpMailer(config.accountSmtpUrl, config.mailFrom), usual, logger);
    return config.mailScope === 'account' ? new AccountOnlyMailer(mailer, logger) : mailer;
  }
  return ['local', 'test'].includes(config.nodeEnv)
    ? new LogMailer(logger)
    : new UnconfiguredMailer(logger);
}

/** Drops messages to the reserved addresses of guests who ordered without an email. */
export class PlaceholderGuardMailer implements Mailer {
  public constructor(private readonly inner: Mailer) {}
  public async send(message: MailMessage): Promise<void> {
    if (isPlaceholderEmail(message.to)) return;
    await this.inner.send(message);
  }
}

/** Fire-and-forget delivery that never fails the request that triggered it. */
export function deliver(mailer: Mailer, logger: Logger, message: MailMessage): void {
  void mailer.send(message).catch(() => {
    logger.warn({ code: 'MAIL_DELIVERY_FAILED' }, 'email delivery failed');
  });
}
