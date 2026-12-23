import { parseDinars } from './collections';
import type { SellerDeliveryRate } from './types';

/** Anderson parcels go through EcoTrack at this address (livraison simple, 2026-12-22). */
export const ANDERSON_HOST = 'anderson.ecotrack.dz';
const ECOTRACK_HOST = /^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$/;

export type CourierRow = { provider: 'yalidine' | 'ecotrack'; host: string | null };
/** The four chips of « Votre transporteur » (approved mockup « Livraison simple »). */
export type CourierChoice = 'yalidine' | 'ecotrack' | 'anderson' | 'other';

const choiceOf = (row: CourierRow): CourierChoice =>
  row.provider === 'yalidine' ? 'yalidine' : row.host === ANDERSON_HOST ? 'anderson' : 'ecotrack';

/** The chip shown first: the connected courier (Yalidine first: its offices reach checkout). */
export function courierChoice(rows: readonly CourierRow[]): CourierChoice {
  if (rows.some((row) => row.provider === 'yalidine')) return 'yalidine';
  const first = rows[0];
  return first ? choiceOf(first) : 'other';
}

/** The connected account behind a chip, if any. */
export const accountFor = (rows: readonly CourierRow[], choice: CourierChoice) =>
  rows.find((row) => choiceOf(row) === choice);

export type ConnectFields = {
  readonly apiId?: string;
  readonly token?: string;
  readonly host?: string;
  readonly fromWilayaCode?: string;
};

/** The body of POST /seller/couriers for a chip, or null while a field is missing or malformed. */
export function connectBody(choice: CourierChoice, fields: ConnectFields) {
  const token = (fields.token ?? '').trim();
  if (choice === 'other' || token.length < 8 || token.length > 500) return null;
  if (choice === 'yalidine') {
    const apiId = (fields.apiId ?? '').trim();
    const from = fields.fromWilayaCode ?? '';
    if (apiId.length < 4 || apiId.length > 200 || !/^[0-9]{2}$/.test(from)) return null;
    return { provider: 'yalidine' as const, apiId, token, fromWilayaCode: from };
  }
  const host = choice === 'anderson' ? ANDERSON_HOST : (fields.host ?? '').trim().toLowerCase();
  if (!ECOTRACK_HOST.test(host)) return null;
  return { provider: 'ecotrack' as const, host, token };
}

/** The two prices every switched-on wilaya shares, if they all share them (« Même prix partout »). */
export function sharedPrices(rates: readonly SellerDeliveryRate[]) {
  const on = rates.filter((r) => r.destination.kind === 'WILAYA' && r.enabled);
  const first = on[0];
  return first &&
    on.every(
      (r) =>
        r.shippingFeeMinor === first.shippingFeeMinor &&
        r.stopDeskFeeMinor === first.stopDeskFeeMinor,
    )
    ? first
    : undefined;
}

export type PriceEdit = { readonly home: string; readonly desk: string };

/**
 * The wilaya rates to send after editing the two-price list: only rows whose prices changed.
 * Delay, collector and on/off are kept; an emptied office price stops office delivery (null).
 */
export function wilayaSaves(
  rates: readonly SellerDeliveryRate[],
  edits: Readonly<Record<string, PriceEdit>>,
) {
  const saves = [];
  for (const [destinationId, edit] of Object.entries(edits)) {
    const current = rates.find((r) => r.destination.id === destinationId);
    const home = parseDinars(edit.home);
    const desk = edit.desk.trim() === '' ? null : parseDinars(edit.desk);
    if (home === null || (edit.desk.trim() !== '' && desk === null)) return 'invalid' as const;
    const deskChanged = desk !== (current?.stopDeskFeeMinor ?? null);
    if (current && home === current.shippingFeeMinor && !deskChanged) continue;
    saves.push({
      destinationId,
      body: {
        expectedVersion: current?.version ?? 0,
        enabled: current?.enabled ?? true,
        shippingFeeMinor: home,
        codCollector: current?.codCollector ?? ('SELLER' as const),
        ...(deskChanged ? { stopDeskFeeMinor: desk } : {}),
      },
    });
  }
  return saves;
}
