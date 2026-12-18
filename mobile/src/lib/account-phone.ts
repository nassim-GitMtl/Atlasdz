/**
 * Phone accounts (owner, 2026-12-18), as in @atlas/contracts: an Algerian mobile signs in like
 * an email; the account's address is then `213…@phone.atlas-dz.invalid`, never mailed.
 */
export function accountPhone(raw: string): string | null {
  let digits = raw.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^0[5-7][0-9]{8}$/.test(digits)) digits = `213${digits.slice(1)}`;
  return /^213[5-7][0-9]{8}$/.test(digits) ? digits : null;
}

/** What the API expects for « E-mail ou téléphone ». */
export function signInId(identifier: string): { email: string } | { phone: string } {
  return accountPhone(identifier) === null ? { email: identifier } : { phone: identifier };
}

/** « 0555 12 34 56 » for a phone account's address, null for any other address. */
export function phoneOfAccountEmail(email: string): string | null {
  const match = /^213([5-7][0-9]{8})@phone\.atlas-dz\.invalid$/i.exec(email);
  return match?.[1]
    ? `0${match[1]}`.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4')
    : null;
}
