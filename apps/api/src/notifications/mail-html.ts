import type { MailMessage } from './mailer.js';

/** The logo's name inside the message (see mail-logo.ts). */
export const LOGO_CID = 'atlas-logo';
type Locale = 'fr' | 'ar' | 'en';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isLink = (line: string) => /^https:\/\/\S+$/.test(line);

/** The language a message was written in: its greeting and letters say it. */
export function mailLocale({ subject, text }: Pick<MailMessage, 'subject' | 'text'>): Locale {
  if (/[\u0600-\u06ff]/.test(subject)) return 'ar';
  return /^Hello\b/.test(text) ? 'en' : 'fr';
}

/** What the button does, from the page it opens. */
const BUTTONS: readonly (readonly [page: RegExp, words: Record<Locale, string>])[] = [
  [/^\/verify-email/, { fr: 'Confirmer mon adresse', ar: 'تأكيد بريدي', en: 'Confirm my address' }],
  [
    /^\/reset-password/,
    { fr: 'Choisir mon mot de passe', ar: 'اختيار كلمة المرور', en: 'Choose my password' },
  ],
  [/^\/(admin\/)?orders?\//, { fr: 'Voir la commande', ar: 'عرض الطلب', en: 'View the order' }],
  [/^\/cart/, { fr: 'Voir mon panier', ar: 'عرض سلّتي', en: 'View my cart' }],
  [/^\/product/, { fr: 'Voir le produit', ar: 'عرض المنتج', en: 'View the product' }],
  [/^\/billing/, { fr: 'Voir ma facture', ar: 'عرض فاتورتي', en: 'View my bill' }],
  [/^\/offers/, { fr: 'Voir mes offres', ar: 'عرض عروضي', en: 'View my offers' }],
];
function buttonLabel(link: string, locale: Locale): string {
  const { pathname } = new URL(link);
  const known = BUTTONS.find(([page]) => page.test(pathname));
  return (known?.[1] ?? { fr: 'Ouvrir Atlas DZ', ar: 'فتح أطلس دي زد', en: 'Open Atlas DZ' })[
    locale
  ];
}

/**
 * The Atlas DZ look of every e-mail (owner, 2026-12-24), made from its plain text, which is always
 * sent next to it: navy header with the logo, the subject as title, and the last link as a button.
 * Tables and inline styles only: that is what mail programs read.
 */
export function mailHtml(message: MailMessage): string {
  const locale = mailLocale(message);
  const rtl = locale === 'ar';
  const side = rtl ? 'right' : 'left';
  const title = message.subject.replace(/^(Atlas DZ|أطلس دي زد)\s*[—:-]\s*/, '');
  const lines = message.text.split('\n');
  const action = lines.findLastIndex(isLink);
  // The signature is the logo and the footer.
  while (/^(Atlas DZ|أطلس دي زد)?$/.test(lines.at(-1)?.trim() ?? 'x')) lines.pop();
  const font = "font-family:Manrope,'Segoe UI',Tahoma,Arial,sans-serif";
  const paragraph = (text: string, small: boolean) =>
    `<p style="margin:0 0 14px;${font};font-size:${small ? 13 : 16}px;line-height:${small ? 20 : 25}px;color:${small ? '#5b6779' : '#171c24'};text-align:${side}">${text}</p>`;
  const blocks: string[] = [];
  let open: string[] = [];
  const close = (after: boolean) => {
    if (open.length > 0) blocks.push(paragraph(open.join('<br>'), after));
    open = [];
  };
  lines.forEach((line, index) => {
    const after = action >= 0 && index > action;
    if (index === action) {
      close(false);
      const href = escape(line);
      blocks.push(
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 18px"><tr><td bgcolor="#2957f5" style="border-radius:10px"><a href="${href}" target="_blank" style="display:inline-block;padding:14px 28px;${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${escape(buttonLabel(line, locale))}</a></td></tr></table>`,
        `<p style="margin:0 0 18px;${font};font-size:12px;line-height:18px;color:#5b6779;text-align:center;word-break:break-all"><a href="${href}" target="_blank" style="color:#1e40c8" dir="ltr">${href}</a></p>`,
      );
    } else if (line.trim() === '') close(after);
    else
      open.push(
        isLink(line)
          ? `<a href="${escape(line)}" target="_blank" style="color:#1e40c8" dir="ltr">${escape(line)}</a>`
          : escape(line),
      );
  });
  close(action >= 0);
  return `<!DOCTYPE html>
<html lang="${locale}" dir="${rtl ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(message.subject)}</title></head>
<body style="margin:0;padding:0;background:#eef1f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f6"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td align="center" bgcolor="#0e1730" style="padding:18px;border-radius:16px 16px 0 0"><img src="cid:${LOGO_CID}" width="170" height="48" alt="atlas dz" style="display:block;border:0;color:#ffffff;${font};font-size:24px;font-weight:800"></td></tr>
<tr><td height="4" bgcolor="#ffb020" style="font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" dir="${rtl ? 'rtl' : 'ltr'}" style="padding:28px 24px 14px;border-radius:0 0 16px 16px">
<h1 style="margin:0 0 18px;${font};font-size:22px;line-height:29px;font-weight:800;color:#171c24;text-align:${side}">${escape(title).replace(/e-mail/g, '<span style="white-space:nowrap">e-mail</span>')}</h1>
${blocks.join('\n')}
</td></tr>
<tr><td align="center" style="padding:18px 12px;${font};font-size:12px;line-height:18px;color:#5b6779">Atlas DZ · <a href="https://atlasdz.shop" style="color:#5b6779">atlasdz.shop</a></td></tr>
</table></td></tr></table></body></html>`;
}
