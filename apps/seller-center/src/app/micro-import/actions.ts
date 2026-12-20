'use server';

import { MicroImportDetailsSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { SellerApiError, submitMicroImportProfile } from '@/lib/api';
import { uploadMicroImportPhoto } from '@/lib/auth';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';

export interface MicroImportState {
  readonly error?: 'csrf' | 'forbidden' | 'invalid' | 'photo' | 'photoMissing' | 'unavailable';
  /** The first refused field, to point at it. */
  readonly field?: string;
  readonly done?: boolean;
}

/** Micro-importation: the card photo (if chosen), then the details, sent to staff. */
export async function saveMicroImportAction(
  _state: MicroImportState,
  form: FormData,
): Promise<MicroImportState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'forbidden' };
  const input = MicroImportDetailsSchema.safeParse({
    cardNumber: form.get('cardNumber'),
    taxId: String(form.get('taxId') ?? '').replace(/\s/g, ''),
    authorisation: form.get('authorisation'),
    beaLast4: form.get('beaLast4'),
  });
  if (!input.success)
    return { error: 'invalid', field: String(input.error.issues[0]?.path[0] ?? '') };
  const file = form.get('cardPhoto');
  if (file instanceof File && file.size > 0) {
    if (
      file.size > 5 * 1024 * 1024 ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    )
      return { error: 'photo' };
    const result = await uploadMicroImportPhoto(token, {
      bytes: await file.arrayBuffer(),
      contentType: file.type,
    });
    if (result === 'invalid') return { error: 'photo' };
    if (result !== 'ok') return { error: result };
  }
  try {
    await submitMicroImportProfile(token, input.data);
  } catch (error) {
    if (error instanceof SellerApiError) {
      if (error.code === 'invalid')
        return error.reason === 'REQUIRED' ? { error: 'photoMissing' } : { error: 'invalid' };
      if (error.code === 'forbidden' || error.code === 'unauthorized')
        return { error: 'forbidden' };
    }
    return { error: 'unavailable' };
  }
  revalidatePath('/micro-import');
  return { done: true };
}
