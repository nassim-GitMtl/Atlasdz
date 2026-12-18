import { keepCommuneOnAccount } from '@/app/account/location-actions';

/**
 * The shopper's commune, chosen once (header, product page or checkout) and kept a year: it
 * shows each seller's delivery price everywhere and is preselected at checkout. Only the
 * commune's id and name; never personal details.
 */
export const COMMUNE_COOKIE = 'atlas_commune';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type SavedCommune = { readonly id: string; readonly name: string };

export function readCommune(raw: string | undefined | null): SavedCommune | null {
  if (!raw) return null;
  let text: string;
  try {
    text = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const [id = '', ...rest] = text.split('|');
  return ID.test(id) ? { id, name: rest.join('|').slice(0, 80) } : null;
}

/**
 * Browser only. A new pick is also kept on the signed-in client's account (owner, 2026-12-18);
 * `fromAccount` writes the account's commune into this browser without sending it back.
 */
export function rememberCommune(id: string, name: string, fromAccount = false) {
  if (!ID.test(id)) return;
  const changed = savedCommune()?.id !== id;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COMMUNE_COOKIE}=${encodeURIComponent(`${id}|${name.slice(0, 80)}`)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  if (changed && !fromAccount) void keepCommuneOnAccount(id).catch(() => undefined);
}

/** Browser only. */
export function savedCommune(): SavedCommune | null {
  const entry = document.cookie.split('; ').find((part) => part.startsWith(`${COMMUNE_COOKIE}=`));
  return readCommune(entry?.slice(COMMUNE_COOKIE.length + 1));
}
