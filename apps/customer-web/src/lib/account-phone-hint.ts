/**
 * The mobile of an import request sent without an account, offered on « Finaliser mon compte »
 * (owner, 2026-12-23). Kept in this tab only, never in an address.
 */
const KEY = 'atlas.account-phone';

export function keepAccountPhone(phone: string | null) {
  try {
    if (phone) sessionStorage.setItem(KEY, phone);
  } catch {
    // Private browsing: the client types it.
  }
}

export function accountPhoneHint(): string {
  try {
    return sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
