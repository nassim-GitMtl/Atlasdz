'use server';
import {
  CreateShopOrderInputSchema,
  EditSellerOrderInputSchema,
  RejectSellerOrderInputSchema,
  ChangeShipmentInputSchema,
  ReceiveReturnInputSchema,
  ProcessSellerOrderInputSchema,
  UuidSchema,
} from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  SellerApiError,
  confirmForCustomer,
  rejectSellerOrder,
  changeShipment,
  loseReturn,
  receiveReturn,
  processSellerOrder,
  chooseOrderOffice,
  setPreorderStage,
  createShopOrder,
  editSellerOrder,
} from '@/lib/api';
import { href, localeFrom } from '@/lib/i18n';
import { parseDinars, parseCost } from '@/lib/quick-edit';
import { accessToken } from '@/lib/session';
import { trustedMutationOrigin } from '@/lib/security';
import { shipmentOf } from '@/lib/ship';
import type { ActionState } from '@/app/actions';
export interface RejectState extends ActionState {
  readonly rejected?: boolean;
}
export async function rejectOrderAction(_state: RejectState, form: FormData): Promise<RejectState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const input = RejectSellerOrderInputSchema.safeParse({
    expectedVersion: Number(form.get('version')),
    reasonCode: form.get('reasonCode'),
  });
  if (!id.success || !input.success || form.get('confirm') !== 'yes') return { error: 'invalid' };
  try {
    await rejectSellerOrder(token, id.data, input.data.expectedVersion, input.data.reasonCode);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/orders');
  revalidatePath(`/orders/${id.data}`);
  return { rejected: true };
}
/** Who delivers, and the tracking number (owner, 2026-12-24), or what is missing. */
const shipmentFrom = (form: FormData) =>
  shipmentOf({
    pick: String(form.get('shipPick') ?? ''),
    other: String(form.get('shipOther') ?? ''),
    tracking: String(form.get('trackingReference') ?? ''),
    orderId: String(form.get('sellerOrderId') ?? ''),
    shopLabel: 'Livraison par la boutique',
  });

/** « Modifier le suivi » (owner, 2026-12-24). */
export async function changeTrackingAction(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const shipment = shipmentFrom(form);
  const input = ChangeShipmentInputSchema.safeParse({
    expectedVersion: Number(form.get('version')),
    shipment: { method: form.get('method'), ...(typeof shipment === 'object' ? shipment : {}) },
  });
  if (!id.success || !input.success) return { error: 'invalid' };
  try {
    await changeShipment(token, id.data, input.data);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/orders');
  revalidatePath(`/orders/${id.data}`);
  return {};
}

export async function processOrderAction(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const action = form.get('action');
  // A missing company or number is refused below.
  const shipment = shipmentFrom(form);
  let version = Number(form.get('version'));
  const input = ProcessSellerOrderInputSchema.safeParse({
    action,
    expectedVersion: version,
    ...(action === 'SHIP'
      ? {
          shipment: {
            // The API also refuses a method that does not match the order's data class.
            method: form.get('dataClass') === 'live' ? 'SELLER_ARRANGED' : 'SELLER_ARRANGED_TEST',
            ...(typeof shipment === 'object' ? shipment : {}),
          },
        }
      : {}),
    // The shop confirms a reported delivery only after ticking that it checked it.
    ...(action === 'CONFIRM_DELIVERY' && form.get('verified') === 'yes' ? { verified: true } : {}),
    // Why the parcel was not delivered (owner, 2026-12-24).
    ...(action === 'REPORT_DELIVERY_FAILED' ? { failureReason: form.get('failureReason') } : {}),
    // A pre-order is accepted with the deposit received, in DA (owner, 2026-12-20).
    ...(action === 'ACCEPT' && form.get('deposit') !== null
      ? { depositMinor: parseDinars(String(form.get('deposit'))) ?? 0 }
      : {}),
    // The courier picked at acceptance (owner, 2026-12-12), kept as default when ticked.
    ...(action === 'ACCEPT' && form.get('carrier')
      ? {
          carrier: carrierFromForm(form),
          ...(form.get('rememberDefault') === 'yes' ? { rememberDefault: true } : {}),
        }
      : {}),
  });
  if (!id.success || !input.success || form.get('confirm') !== 'yes') return { error: 'invalid' };
  try {
    // Simple steps: « Expédier » from Acceptée records the preparation first.
    if (input.data.action === 'SHIP' && form.get('status') === 'ACCEPTED') {
      const prepared = await processSellerOrder(token, id.data, {
        action: 'PREPARE',
        expectedVersion: version,
      });
      version = prepared.version;
    }
    await processSellerOrder(token, id.data, { ...input.data, expectedVersion: version });
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/orders');
  revalidatePath(`/orders/${id.data}`);
  return {};
}

/** The shop records « Confirmée par téléphone / WhatsApp » (2026-12-12/18). */
export async function customerConfirmedAction(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const channel = form.get('channel');
  if (!id.success || (channel !== 'PHONE' && channel !== 'WHATSAPP')) return { error: 'invalid' };
  const note = String(form.get('body') ?? '').trim();
  try {
    await confirmForCustomer(token, id.data, {
      channel,
      ...(note ? { note: note.slice(0, 500) } : {}),
    });
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/orders');
  revalidatePath(`/orders/${id.data}`);
  return {};
}

/** The courier office a pickup order goes to (owner, 2026-12-19). */
export async function chooseOfficeAction(form: FormData): Promise<void> {
  const h = await headers();
  const token = await accessToken();
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const office = UuidSchema.safeParse(form.get('officeId'));
  if (
    trustedMutationOrigin(process.env, h.get('origin'), h.get('host')) &&
    token &&
    id.success &&
    office.success
  ) {
    await chooseOrderOffice(token, id.data, office.data).catch(() => undefined);
    revalidatePath(`/orders/${id.data}`);
  }
}

/** « OWN:yalidine », « ATLAS:<id> », « SHOP » or « OTHER » with its typed name. */
function carrierFromForm(form: FormData): unknown {
  const value = String(form.get('carrier') ?? '');
  const [kind, ref] = value.split(':');
  if (kind === 'OWN') return { kind, provider: ref };
  if (kind === 'ATLAS') return { kind, accountId: ref };
  if (kind === 'OTHER') return { kind, name: String(form.get('carrierName') ?? '').trim() };
  return { kind: 'SHOP' };
}

/** Import list (owner, 2026-12-20): ticked pre-orders bought, or arrived in Algeria. */
export async function preorderStageAction(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const ids = form.getAll('sellerOrderId').map(String);
  const stage = form.get('stage');
  if (
    ids.length === 0 ||
    ids.length > 200 ||
    !ids.every((id) => UuidSchema.safeParse(id).success) ||
    (stage !== 'BOUGHT' && stage !== 'ARRIVED')
  )
    return { error: 'invalid' };
  try {
    await setPreorderStage(token, ids, stage);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/preorders');
  for (const id of ids) revalidatePath(`/orders/${id}`);
  return {};
}

/** What a shop order form shows after sending: the API's reason when it refused. */
export interface ShopOrderState extends ActionState {
  readonly reason?: string;
}
const failed = (error: unknown): ShopOrderState =>
  error instanceof SellerApiError
    ? { error: error.code, ...(error.reason ? { reason: error.reason } : {}) }
    : { error: 'unavailable' };
const payloadOf = (form: FormData): unknown => {
  try {
    return JSON.parse(String(form.get('payload') ?? ''));
  } catch {
    return null;
  }
};

/** « Créer la commande » (owner, 2026-12-22): accepted at once, then its page. */
export async function createShopOrderAction(
  _state: ShopOrderState,
  form: FormData,
): Promise<ShopOrderState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const input = CreateShopOrderInputSchema.safeParse(payloadOf(form));
  if (!input.success) return { error: 'invalid' };
  let id: string;
  try {
    id = (await createShopOrder(token, input.data)).id;
  } catch (error) {
    return failed(error);
  }
  revalidatePath('/orders');
  redirect(href(`/orders/${id}`, localeFrom(String(form.get('lang') ?? ''))));
}

/** « Enregistrer les modifications »: the client sees the change and is told. */
export async function editShopOrderAction(
  _state: ShopOrderState,
  form: FormData,
): Promise<ShopOrderState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const input = EditSellerOrderInputSchema.safeParse(payloadOf(form));
  if (!id.success || !input.success) return { error: 'invalid' };
  try {
    await editSellerOrder(token, id.data, input.data);
  } catch (error) {
    return failed(error);
  }
  revalidatePath('/orders');
  revalidatePath(`/orders/${id.data}`);
  redirect(href(`/orders/${id.data}`, localeFrom(String(form.get('lang') ?? ''))));
}

/**
 * « Colis récupéré » (owner, 2026-12-24): one parcel with its pieces, or several at once with
 * everything back in stock. What was paid for the return is always said.
 */
export async function receiveReturnAction(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const ids = form.getAll('sellerOrderId').map(String);
  const feeMinor = parseCost(String(form.get('fee') ?? ''));
  const note = String(form.get('note') ?? '').trim();
  if (ids.length === 0 || ids.length > 200 || feeMinor === undefined) return { error: 'invalid' };
  try {
    for (const id of ids) {
      // « offerId=pieces », one per product sent.
      const input = ReceiveReturnInputSchema.safeParse({
        items: form.getAll(`items-${id}`).map((offerId) => ({
          offerId,
          restocked: Number(form.get(`good-${id}-${String(offerId)}`)),
        })),
        feeMinor,
        ...(note ? { note } : {}),
      });
      if (!UuidSchema.safeParse(id).success || !input.success) return { error: 'invalid' };
      await receiveReturn(token, id, input.data);
    }
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  } finally {
    revalidatePath('/returns');
    for (const id of ids) revalidatePath(`/orders/${id}`);
  }
  return {};
}

/** « Colis perdu »: nothing goes back in stock. */
export async function loseReturnAction(_state: ActionState, form: FormData): Promise<ActionState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const note = String(form.get('note') ?? '').trim();
  if (!id.success) return { error: 'invalid' };
  try {
    await loseReturn(token, id.data, note ? { note: note.slice(0, 300) } : {});
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/returns');
  revalidatePath(`/orders/${id.data}`);
  return {};
}
