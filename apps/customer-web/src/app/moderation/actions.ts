'use server';

import {
  BlockInputSchema,
  ReportContentInputSchema,
  UuidSchema,
  type BlockInput,
} from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { customerToken } from '@/lib/cart-api';
import { blockContent, reportContent, unblockContent } from '@/lib/cart-client';
import { customerTrustedOrigin } from '@/lib/customer-security';

/** Report and block (App Store guideline 1.2) from the shop's pages. */
export type ModerationResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

async function signedIn(): Promise<string | null> {
  const h = await headers();
  if (!customerTrustedOrigin(process.env, h.get('origin'), h.get('host'))) return null;
  return (await customerToken()) ?? null;
}
const failed = (error: unknown): ModerationResult => ({
  ok: false,
  error: error instanceof Error && error.message === 'auth' ? 'auth' : 'unavailable',
});

export async function reportAction(input: unknown): Promise<ModerationResult> {
  const token = await signedIn();
  if (token === null) return { ok: false, error: 'auth' };
  const parsed = ReportContentInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  try {
    await reportContent(token, parsed.data);
  } catch (error) {
    return failed(error);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function blockAction(input: BlockInput): Promise<ModerationResult> {
  const token = await signedIn();
  if (token === null) return { ok: false, error: 'auth' };
  const parsed = BlockInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  try {
    await blockContent(token, parsed.data);
  } catch (error) {
    return failed(error);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function unblockAction(blockId: string): Promise<ModerationResult> {
  const token = await signedIn();
  if (token === null) return { ok: false, error: 'auth' };
  if (!UuidSchema.safeParse(blockId).success) return { ok: false, error: 'invalid' };
  try {
    await unblockContent(token, blockId);
  } catch (error) {
    return failed(error);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}
