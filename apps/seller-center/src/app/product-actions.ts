'use server';
import { productProposalIssue, SubmitProductInputSchema, UuidSchema } from '@atlas/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { SellerApiError, autoApproveProduct, submitProduct, reviewProduct } from '@/lib/api';
import { uploadProductPhoto } from '@/lib/auth';
import {
  parseProductValues,
  parseProductReview,
  emptyProductValues,
  type ProductValues,
} from '@/lib/product-input';
import { trustedMutationOrigin } from '@/lib/security';
import { accessToken } from '@/lib/session';
import { href, localeFrom } from '@/lib/i18n';
import type { ActionState } from './actions';

export interface ProductActionState {
  readonly error?: ActionState['error'];
  readonly values?: ProductValues;
  readonly reason?: string;
}
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
async function originAllowed() {
  const h = await headers();
  return trustedMutationOrigin(process.env, h.get('origin'), h.get('host'));
}
export async function submitProductAction(
  _state: ProductActionState,
  form: FormData,
): Promise<ProductActionState> {
  const values = Object.fromEntries(
    Object.keys(emptyProductValues).map((key) => [key, String(form.get(key) ?? '')]),
  ) as ProductValues;
  if (!(await originAllowed())) return { error: 'csrf', values };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized', values };
  const parsed = parseProductValues(values);
  if (!parsed.success) return { error: 'invalid', values };
  // A name, and a 40-character description or « Aidez-moi » (owner, 2026-12-11).
  if (productProposalIssue(parsed.data)) return { error: 'descriptionShort', values };
  // A new product is sent with 1 or 2 photos (a revision keeps the product's photos).
  const photos =
    values.revisionOfSubmissionId === ''
      ? ['photo1', 'photo2']
          .map((key) => form.get(key))
          .filter((file): file is File => file instanceof File && file.size > 0)
      : [];
  if (values.revisionOfSubmissionId === '') {
    if (photos.length === 0) return { error: 'photoRequired', values };
    if (photos.some((file) => file.size > 5 * 1024 * 1024 || !PHOTO_TYPES.includes(file.type)))
      return { error: 'photoInvalid', values };
  }
  let submissionId: string;
  try {
    submissionId = (await submitProduct(token, parsed.data)).id;
  } catch (error) {
    if (error instanceof SellerApiError && error.reason === 'VARIANTS_LOCKED')
      return { error: 'variantsLocked', values };
    return { error: error instanceof SellerApiError ? error.code : 'unavailable', values };
  }
  // A photo that fails here leaves the proposal flagged "no photo" in the list, to add there.
  for (const file of photos)
    await uploadProductPhoto(token, submissionId, await file.arrayBuffer(), file.type, 'proposal');
  // With automatic approval switched on by staff, the product is approved now (else it waits).
  const approval = await autoApproveProduct(token, submissionId).catch(() => null);
  const approved = approval?.status === 'APPROVED';
  revalidatePath('/products');
  revalidatePath('/moderation/products');
  revalidatePath('/offers');
  redirect(
    `${href('/products', localeFrom(String(form.get('lang'))))}&${approved ? 'approved' : 'submitted'}=1`,
  );
}
export async function reviewProductAction(
  _state: ProductActionState,
  form: FormData,
): Promise<ProductActionState> {
  const reason = String(form.get('reason') ?? '');
  if (form.get('confirm') !== 'yes') return { error: 'invalid', reason };
  if (!(await originAllowed())) return { error: 'csrf', reason };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized', reason };
  const input = parseProductReview(form);
  const id = UuidSchema.safeParse(form.get('id'));
  if (!input.success || !id.success) return { error: 'invalid', reason };
  try {
    await reviewProduct(token, id.data, input.data);
  } catch (error) {
    if (error instanceof SellerApiError && error.reason === 'PRODUCT_PHOTO_REQUIRED')
      return { error: 'photoRequired', reason };
    return { error: error instanceof SellerApiError ? error.code : 'unavailable', reason };
  }
  revalidatePath('/moderation/products');
  revalidatePath('/products');
  revalidatePath('/offers/new');
  revalidatePath(`/moderation/products/${id.data}`);
  redirect(
    `${href(`/moderation/products/${id.data}`, localeFrom(String(form.get('lang'))))}&reviewed=1`,
  );
}

/**
 * « Importer un fichier » (owner, 2026-12-20): one product of the spreadsheet with its 1 or 2
 * photos, checked again here, sent for approval like « Nouveau produit ».
 */
export async function importProductAction(
  form: FormData,
): Promise<
  { readonly ok: true; readonly approved: boolean } | { readonly ok: false; readonly error: string }
> {
  if (!(await originAllowed())) return { ok: false, error: 'csrf' };
  const token = await accessToken();
  if (!token) return { ok: false, error: 'unauthorized' };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('product') ?? ''));
  } catch {
    return { ok: false, error: 'invalid' };
  }
  const parsed = SubmitProductInputSchema.safeParse(raw);
  if (!parsed.success || parsed.data.revisionOfSubmissionId || productProposalIssue(parsed.data))
    return { ok: false, error: 'invalid' };
  const photos = ['photo1', 'photo2']
    .map((key) => form.get(key))
    .filter((file): file is File => file instanceof File && file.size > 0);
  if (photos.length === 0) return { ok: false, error: 'photoRequired' };
  if (photos.some((file) => file.size > 5 * 1024 * 1024 || !PHOTO_TYPES.includes(file.type)))
    return { ok: false, error: 'photoInvalid' };
  let submissionId: string;
  try {
    submissionId = (await submitProduct(token, parsed.data)).id;
  } catch (error) {
    return { ok: false, error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  for (const file of photos)
    await uploadProductPhoto(token, submissionId, await file.arrayBuffer(), file.type, 'proposal');
  const approval = await autoApproveProduct(token, submissionId).catch(() => null);
  revalidatePath('/products');
  revalidatePath('/moderation/products');
  return { ok: true, approved: approval?.status === 'APPROVED' };
}
