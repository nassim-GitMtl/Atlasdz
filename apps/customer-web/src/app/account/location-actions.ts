'use server';

import { customerToken } from '@/lib/cart-api';
import { saveAccountLocation } from '@/lib/orders-api';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Keeps the commune just picked on the signed-in client's account (owner, 2026-12-18), so a new
 * browser or the app starts from it. Signed out: nothing to do (the cookie is enough).
 */
export async function keepCommuneOnAccount(communeId: string): Promise<void> {
  if (typeof communeId !== 'string' || !ID.test(communeId)) return;
  const token = await customerToken();
  if (!token) return;
  await saveAccountLocation(token, communeId).catch(() => undefined);
}
