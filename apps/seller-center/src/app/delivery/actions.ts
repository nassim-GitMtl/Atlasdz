'use server';
import {
  ShippingOfficeInputSchema,
  ConnectCourierInputSchema,
  CourierProviderSchema,
  SetSellerDeliveryRateInputSchema,
  StopDeskIdSchema,
  UuidSchema,
} from '@atlas/contracts';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  SellerApiError,
  applyRateImport,
  connectCourier,
  continueRateImport,
  startRateImport,
  type RateImport,
  createOrderParcel,
  removeCourier,
  setDeliveryRate,
  setAllWilayaRates,
  setPickup,
  setFreeShipping,
  setDefaultCarrier,
  addShippingOffice,
  removeShippingOffice,
} from '@/lib/api';
import { accessToken } from '@/lib/session';
import { trustedMutationOrigin } from '@/lib/security';
import { moneyToMinor } from '@/lib/offer-input';
import { ecotrackHost } from '@/lib/courier-copy';
import type { ActionState } from '@/app/actions';
import type { CarrierChoice, SellerDeliveryRate } from '@atlas/contracts';
import { parseBulkDelivery } from '@/lib/delivery-bulk';

export interface BulkDeliveryState {
  readonly error?: ActionState['error'];
  readonly updated?: SellerDeliveryRate[];
  readonly failed?: string[];
}

export async function saveBulkDeliveryAction(
  _state: BulkDeliveryState,
  form: FormData,
): Promise<BulkDeliveryState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const parsed = parseBulkDelivery(form);
  if (!parsed) return { error: 'invalid' };
  const updated: SellerDeliveryRate[] = [];
  const failed: string[] = [];
  // Bounded concurrency; each destination retains the existing API's ownership/version checks.
  for (let start = 0; start < parsed.targets.length; start += 4) {
    await Promise.all(
      parsed.targets.slice(start, start + 4).map(async (target) => {
        try {
          updated.push(
            await setDeliveryRate(token, target.id, {
              ...parsed.input,
              expectedVersion: target.version,
            }),
          );
        } catch {
          failed.push(target.id);
        }
      }),
    );
  }
  revalidatePath('/delivery');
  return { updated, failed };
}
export interface SamePriceState extends ActionState {
  readonly done?: number;
}
/** « Même prix partout » (livraison simple, 2026-12-22): home fee, office fee (empty: none). */
export async function samePriceAction(
  _state: SamePriceState,
  form: FormData,
): Promise<SamePriceState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const home = moneyToMinor(String(form.get('home') ?? ''));
  const deskText = String(form.get('desk') ?? '').trim();
  const desk = deskText === '' ? null : moneyToMinor(deskText);
  if (home === undefined || desk === undefined) return { error: 'invalid' };
  try {
    await setAllWilayaRates(token, { homeFeeMinor: home, deskFeeMinor: desk });
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/delivery');
  return { done: Date.now() };
}
export interface DeliveryState extends ActionState {
  readonly saved?: boolean;
}
export async function saveDeliveryAction(
  _state: DeliveryState,
  form: FormData,
): Promise<DeliveryState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('destinationId'));
  const inherited = form.get('useWilayaRate') === 'yes';
  const enabled = !inherited && form.get('enabled') === 'yes';
  const minDays = String(form.get('minDays') ?? '').trim();
  const maxDays = String(form.get('maxDays') ?? '').trim();
  // Both empty clears the stated delivery time; a half-filled range is refused.
  const deliveryDays =
    !enabled || (minDays === '' && maxDays === '')
      ? null
      : { min: Number(minDays), max: Number(maxDays) };
  const deskFee = form.has('stopDeskFee') ? String(form.get('stopDeskFee')).trim() : null;
  const input = SetSellerDeliveryRateInputSchema.safeParse({
    expectedVersion: Number(form.get('version')),
    enabled,
    shippingFeeMinor: enabled ? moneyToMinor(String(form.get('fee') ?? '')) : 0,
    codCollector: enabled ? form.get('collector') : 'SELLER',
    useWilayaRate: inherited,
    ...(inherited ? {} : { deliveryDays }),
    // Wilaya forms only: empty stops offering stop desk; an unreadable amount is refused (-1).
    ...(deskFee === null
      ? {}
      : { stopDeskFeeMinor: deskFee === '' ? null : (moneyToMinor(deskFee) ?? -1) }),
  });
  if (!id.success || !input.success || form.get('confirm') !== 'yes') return { error: 'invalid' };
  try {
    await setDeliveryRate(token, id.data, input.data);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/delivery');
  return { saved: true };
}

export interface CourierState extends ActionState {
  /** Why the API refused (COURIER_REFUSED, DESTINATION_MISSING…), when it says. */
  readonly reason?: string;
  readonly done?: number;
}
const failure = (error: unknown): CourierState =>
  error instanceof SellerApiError
    ? { error: error.code, ...(error.reason ? { reason: error.reason } : {}) }
    : { error: 'unavailable' };
export async function connectCourierAction(
  _state: CourierState,
  form: FormData,
): Promise<CourierState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const input = ConnectCourierInputSchema.safeParse(
    form.get('provider') === 'yalidine'
      ? {
          provider: 'yalidine',
          apiId: text('apiId'),
          token: text('token'),
          fromWilayaCode: text('fromWilayaCode'),
        }
      : { provider: 'ecotrack', host: ecotrackHost(text('host')), token: text('token') },
  );
  if (!input.success) return { error: 'invalid' };
  try {
    await connectCourier(token, input.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath('/delivery');
  return { done: Date.now() };
}
export async function removeCourierAction(
  _state: CourierState,
  form: FormData,
): Promise<CourierState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const provider = CourierProviderSchema.safeParse(form.get('provider'));
  if (!provider.success || form.get('confirm') !== 'yes') return { error: 'invalid' };
  try {
    await removeCourier(token, provider.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath('/delivery');
  return { done: Date.now() };
}
export async function createParcelAction(
  _state: CourierState,
  form: FormData,
): Promise<CourierState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const id = UuidSchema.safeParse(form.get('sellerOrderId'));
  const provider = CourierProviderSchema.safeParse(form.get('provider'));
  // A stop desk only with the customer's agreement (confirmed by the seller).
  const desk = form.has('stopDeskId') ? StopDeskIdSchema.safeParse(form.get('stopDeskId')) : null;
  if (
    !id.success ||
    !provider.success ||
    (desk && (!desk.success || form.get('stopDeskAgreed') !== 'yes'))
  )
    return { error: 'invalid' };
  try {
    await createOrderParcel(token, id.data, provider.data, desk?.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/orders/${id.data}`);
  return { done: Date.now() };
}

export interface RateImportState extends ActionState {
  readonly item?: RateImport;
  readonly changed?: number;
}
const importFailure = (error: unknown): RateImportState =>
  error instanceof SellerApiError ? { error: error.code } : { error: 'unavailable' };
async function guarded(): Promise<string | RateImportState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  return token ?? { error: 'unauthorized' };
}

/** Starts reading the seller's courier prices (from the wilaya its parcels leave). */
export async function startRateImportAction(
  _state: RateImportState,
  form: FormData,
): Promise<RateImportState> {
  const token = await guarded();
  if (typeof token !== 'string') return token;
  const provider = CourierProviderSchema.safeParse(form.get('provider'));
  const fromWilaya = String(form.get('fromWilaya') ?? '');
  if (!provider.success || !/^[0-9]{2}$/.test(fromWilaya)) return { error: 'invalid' };
  try {
    return { item: (await startRateImport(token, { provider: provider.data, fromWilaya })).item };
  } catch (error) {
    return importFailure(error);
  }
}

/** Reads the next part (the page calls it again until everything is read). */
export async function continueRateImportAction(
  _state: RateImportState,
  form: FormData,
): Promise<RateImportState> {
  const token = await guarded();
  if (typeof token !== 'string') return token;
  const id = UuidSchema.safeParse(form.get('id'));
  if (!id.success) return { error: 'invalid' };
  try {
    return { item: (await continueRateImport(token, id.data)).item };
  } catch (error) {
    return importFailure(error);
  }
}

/** Applies the previewed prices to the shop's delivery settings. */
export async function applyRateImportAction(
  _state: RateImportState,
  form: FormData,
): Promise<RateImportState> {
  const token = await guarded();
  if (typeof token !== 'string') return token;
  const id = UuidSchema.safeParse(form.get('id'));
  if (!id.success) return { error: 'invalid' };
  try {
    const applied = await applyRateImport(token, id.data);
    revalidatePath('/delivery');
    return { item: applied.item, changed: applied.changed };
  } catch (error) {
    return importFailure(error);
  }
}

export interface PickupState {
  readonly error?: ActionState['error'];
  readonly done?: boolean;
}
/** The shop's pickup commune: couriers' prices to customers are counted from it. */
export async function savePickupAction(_state: PickupState, form: FormData): Promise<PickupState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const communeId = UuidSchema.safeParse(form.get('communeId'));
  if (!communeId.success) return { error: 'invalid' };
  try {
    await setPickup(token, communeId.data);
  } catch (error) {
    return { error: error instanceof SellerApiError ? error.code : 'unavailable' };
  }
  revalidatePath('/delivery');
  return { done: true };
}

export interface FreeShippingState {
  readonly error?: 'invalid' | 'csrf' | 'unauthorized' | 'unavailable';
  readonly done?: boolean;
}

/** « Livraison gratuite dès X DA » (owner, 2026-12-12): on/off, amount, home/office, wilayas. */
export async function freeShippingAction(
  _state: FreeShippingState,
  form: FormData,
): Promise<FreeShippingState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const enabled = form.get('enabled') === 'on';
  const amount = String(form.get('min') ?? '').trim();
  const minSubtotalMinor = amount === '' ? 0 : moneyToMinor(amount);
  const modes = String(form.get('modes') ?? 'BOTH');
  const everywhere = form.get('where') !== 'some';
  const wilayaIds = everywhere ? [] : form.getAll('wilaya').map(String);
  const communeIds = everywhere ? [] : form.getAll('commune').map(String);
  if (
    minSubtotalMinor === undefined ||
    (modes !== 'BOTH' && modes !== 'HOME' && modes !== 'DESK') ||
    (!everywhere && wilayaIds.length + communeIds.length === 0)
  )
    return { error: 'invalid' };
  try {
    await setFreeShipping(token, {
      enabled,
      minSubtotalMinor,
      modes,
      wilayaIds,
      communeIds,
    });
  } catch (error) {
    return {
      error:
        error instanceof SellerApiError && error.code === 'unauthorized'
          ? 'unauthorized'
          : 'unavailable',
    };
  }
  revalidatePath('/delivery');
  return { done: true };
}

/** The shop's default courier, preselected when accepting orders (owner, 2026-12-12). */
export async function defaultCarrierAction(
  _state: FreeShippingState,
  form: FormData,
): Promise<FreeShippingState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const [kind, ref = ''] = String(form.get('carrier') ?? '').split(':');
  const name = String(form.get('carrierName') ?? '').trim();
  let choice: CarrierChoice;
  if (kind === 'OWN' && (ref === 'yalidine' || ref === 'ecotrack'))
    choice = { kind: 'OWN', provider: ref };
  else if (kind === 'ATLAS') choice = { kind: 'ATLAS', accountId: ref };
  else if (kind === 'OTHER') {
    if (name.length < 2 || name.length > 60) return { error: 'invalid' };
    choice = { kind: 'OTHER', name };
  } else choice = { kind: 'SHOP' };
  try {
    await setDefaultCarrier(token, choice);
  } catch {
    return { error: 'invalid' };
  }
  revalidatePath('/delivery');
  return { done: true };
}

/** « Bureaux d'expédition » (owner, 2026-12-19): adds an office with its Google Maps link. */
export async function addOfficeAction(
  _state: FreeShippingState,
  form: FormData,
): Promise<FreeShippingState> {
  const h = await headers();
  if (!trustedMutationOrigin(process.env, h.get('origin'), h.get('host'))) return { error: 'csrf' };
  const token = await accessToken();
  if (!token) return { error: 'unauthorized' };
  const text = (key: string) => {
    const value = String(form.get(key) ?? '').trim();
    return value === '' ? undefined : value;
  };
  const input = ShippingOfficeInputSchema.safeParse({
    name: text('name') ?? '',
    ...(text('address') ? { address: text('address') } : {}),
    ...(text('mapsUrl') ? { mapsUrl: text('mapsUrl') } : {}),
  });
  if (!input.success) return { error: 'invalid' };
  try {
    await addShippingOffice(token, input.data);
  } catch {
    return { error: 'invalid' };
  }
  revalidatePath('/delivery');
  return { done: true };
}

/** Removes one office (orders already sent there keep their copy). */
export async function removeOfficeAction(form: FormData): Promise<void> {
  const h = await headers();
  const token = await accessToken();
  const id = String(form.get('officeId') ?? '');
  if (
    trustedMutationOrigin(process.env, h.get('origin'), h.get('host')) &&
    token &&
    UuidSchema.safeParse(id).success
  )
    await removeShippingOffice(token, id).catch(() => undefined);
  revalidatePath('/delivery');
}
