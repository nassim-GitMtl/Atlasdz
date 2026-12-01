import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'atlas_seller_session';

export async function accessToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Remembers whether the signed-in account is a seller or Atlas staff, to pick the menu.
 * Display only: the API authorises every request with the session token. */
export const KIND_COOKIE = 'atlas_seller_kind';
export type AccountKind = 'seller' | 'staff';
export async function accountKind(): Promise<AccountKind | undefined> {
  const value = (await cookies()).get(KIND_COOKIE)?.value;
  return value === 'seller' || value === 'staff' ? value : undefined;
}

/** The other Seller Center space of this account (`staff` or `seller_user`), to switch. */
export const OTHER_SPACE_COOKIE = 'atlas_seller_other_space';
export async function otherSpace(): Promise<'staff' | 'seller_user' | undefined> {
  const value = (await cookies()).get(OTHER_SPACE_COOKIE)?.value;
  return value === 'staff' || value === 'seller_user' ? value : undefined;
}

/** Set at sign-in for a platform administrator (display only, like the kind). */
export const ADMIN_COOKIE = 'atlas_seller_admin';
export async function isAdministrator(): Promise<boolean> {
  return (await cookies()).get(ADMIN_COOKIE)?.value === '1';
}
