/**
 * Courier adapters: the seller's own courier account creates the parcel for an order and reports
 * its status. Field names follow the open-source clients listed in
 * docs/implementation/COURIERS.md; items marked unconfirmed there are read defensively.
 * Requests only ever go to the courier's fixed host, never follow redirects and time out.
 */

import type { CourierStage } from '@atlas/contracts';

export const COURIER_PROVIDERS = ['yalidine', 'ecotrack'] as const;
export type CourierProvider = (typeof COURIER_PROVIDERS)[number];

/** What a seller saves to connect an account (never returned, stored encrypted). */
export interface CourierCredentials {
  /** Yalidine: API id; unused by EcoTrack. */
  readonly apiId?: string;
  readonly token: string;
}

export interface CourierAccount {
  readonly provider: CourierProvider;
  /** EcoTrack only: the courier's own subdomain, e.g. `dhd.ecotrack.dz`. */
  readonly host: string | null;
  /** Yalidine only: the wilaya parcels leave from (French name). */
  readonly fromWilayaName: string | null;
  readonly credentials: CourierCredentials;
}

/** The parcel, from the order's delivery contact and snapshot. */
export interface CourierParcel {
  readonly reference: string;
  readonly recipientName: string;
  readonly phone: string;
  readonly address: string;
  /** Two-digit wilaya code, e.g. `16`. */
  readonly wilayaCode: string;
  readonly wilayaName: string;
  readonly communeName: string;
  /** What the courier collects from the buyer, in dinars. */
  readonly amountDzd: number;
  readonly products: string;
  readonly note: string | null;
  /** Collect at this courier office instead of home delivery (customer agreed). */
  readonly stopDesk: { readonly id: string; readonly communeName: string } | null;
}

/** A courier office in the destination wilaya. */
export interface StopDesk {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly communeName: string;
}

export interface CreatedParcel {
  readonly tracking: string;
  /** A label the seller can open, when the courier returns one. */
  readonly labelUrl: string | null;
}

export interface ParcelStatus {
  /** The courier's own wording or key, shown as is. */
  readonly status: string;
  /** The plain stage it maps to (OTHER when the wording is not known). */
  readonly stage: CourierStage;
  /** Delivered, returned, cancelled: no more reads needed. */
  readonly final: boolean;
}

/** A courier's price to one commune, in dinars (null: no such delivery). */
export interface CourierCommuneRate {
  readonly name: string;
  readonly home: number | null;
  readonly desk: number | null;
}

/**
 * What a courier charges to one of its wilayas, in dinars: per commune when it says (Yalidine),
 * else one price for the wilaya (EcoTrack, `communes` null). Null prices: not delivered there.
 */
export interface CourierWilayaRate {
  readonly home: number | null;
  readonly desk: number | null;
  readonly communes: readonly CourierCommuneRate[] | null;
}

/** One step of reading a courier's prices: what was read, and the wilayas still to read. */
export interface CourierRateStep {
  readonly fetched: Readonly<Record<string, CourierWilayaRate>>;
  readonly pending: readonly number[];
}

export class CourierError extends Error {
  public constructor(
    public readonly code: 'CREDENTIALS_REFUSED' | 'REJECTED' | 'UNAVAILABLE' | 'NOT_FOUND',
    /** The courier's own message, when it gives one (shown to the seller). */
    public readonly courierMessage: string | null = null,
  ) {
    super(code);
    this.name = 'CourierError';
  }
}

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

const ECOTRACK_HOST = /^[a-z0-9][a-z0-9-]{1,38}\.ecotrack\.dz$/;
export const validEcotrackHost = (host: string) => ECOTRACK_HOST.test(host);

const message = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 300) : null;

function parseJson(text: string): unknown {
  try {
    return text ? (JSON.parse(text) as unknown) : null;
  } catch {
    return null;
  }
}

async function call(
  fetcher: HttpFetch,
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new CourierError('UNAVAILABLE');
  }
  const text = await response.text().catch(() => '');
  const body = parseJson(text);
  if (response.status === 401 || response.status === 403)
    throw new CourierError('CREDENTIALS_REFUSED');
  if (response.status >= 500) throw new CourierError('UNAVAILABLE');
  return { status: response.status, body };
}

/** A price in whole dinars (numbers or numeric strings); anything else or zero: none. */
function dinars(value: unknown): number | null {
  const amount = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0 && amount <= 100_000
    ? Math.round(amount)
    : null;
}
const wilayaNumber = (value: unknown): number | null => {
  const id = Number(value);
  return Number.isInteger(id) && id >= 1 && id <= 99 ? id : null;
};
const listOf = (body: unknown): Record<string, unknown>[] => {
  const list = (body as { data?: unknown } | null)?.data ?? body;
  return Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
};
const truthy = (value: unknown) => value === true || value === 1 || value === '1';

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const FINAL_STAGES: ReadonlySet<CourierStage> = new Set(['DELIVERED', 'RETURNED', 'CANCELLED']);

/** Yalidine's French wording (e.g. « Sorti en livraison », « Retourné au vendeur »). */
function yalidineStage(status: string): CourierStage {
  const s = plain(status);
  if (s.startsWith('livr')) return 'DELIVERED';
  if (/^(sorti en livraison|pret pour livreur)/.test(s)) return 'OUT_FOR_DELIVERY';
  if (/^(tentative echouee|echec livraison|en alerte)/.test(s)) return 'ATTEMPT_FAILED';
  if (s.startsWith('retourne au vendeur')) return 'RETURNED';
  if (s.startsWith('retour')) return 'RETURNING';
  if (/^(annul|supprim)/.test(s)) return 'CANCELLED';
  if (/^(pas encore|a verifier|en preparation|pret a expedier)/.test(s)) return 'PENDING';
  if (
    /^(ramasse|expedie|centre|transfert|vers wilaya|recu a wilaya|en localisation|bloque|debloque)/.test(
      s,
    )
  )
    return 'IN_TRANSIT';
  return 'OTHER';
}

/** EcoTrack's status keys (unconfirmed list, see COURIERS.md). */
const ECOTRACK_STAGES: Readonly<Record<string, CourierStage>> = {
  prete_a_expedier: 'PENDING',
  en_preparation: 'PENDING',
  en_ramassage: 'IN_TRANSIT',
  vers_hub: 'IN_TRANSIT',
  en_hub: 'IN_TRANSIT',
  vers_wilaya: 'IN_TRANSIT',
  en_livraison: 'OUT_FOR_DELIVERY',
  suspendu: 'ATTEMPT_FAILED',
  livred: 'DELIVERED',
  encaissed: 'DELIVERED',
  payed: 'DELIVERED',
  paye_et_archive: 'DELIVERED',
  return_asked: 'RETURNING',
  return_in_transit: 'RETURNING',
  return_received: 'RETURNED',
  retour_recu: 'RETURNED',
  retour_archive: 'RETURNED',
  annule: 'CANCELLED',
};

/** A courier status read as stage and finality (a final parcel is not read again). */
export function readStatus(provider: CourierProvider, status: string): ParcelStatus {
  const stage =
    provider === 'yalidine' ? yalidineStage(status) : (ECOTRACK_STAGES[plain(status)] ?? 'OTHER');
  const abandoned =
    provider === 'yalidine' && /^(colis abandonn|echange echoue)/.test(plain(status));
  return { status: status.slice(0, 120), stage, final: FINAL_STAGES.has(stage) || abandoned };
}

/** Yalidine's API address. */
export const YALIDINE_BASE = 'https://api.yalidine.app/v1';
/**
 * Guepex (same group, same API). Not yet confirmed with a real account: connecting checks the
 * key, so a wrong address fails visibly (CREDENTIALS_REFUSED or UNAVAILABLE).
 */
export const GUEPEX_BASE = 'https://api.guepex.app/v1';

/** Yalidine and Guepex: `<base>/…`, headers X-API-ID / X-API-TOKEN. */
export function yalidine(fetcher: HttpFetch = fetch, base: string = YALIDINE_BASE) {
  const headers = (credentials: CourierCredentials) => ({
    'X-API-ID': credentials.apiId ?? '',
    'X-API-TOKEN': credentials.token,
    accept: 'application/json',
    'content-type': 'application/json',
  });
  return {
    async check(account: CourierAccount): Promise<void> {
      const { status } = await call(fetcher, `${base}/wilayas/`, {
        method: 'GET',
        headers: headers(account.credentials),
      });
      if (status !== 200) throw new CourierError('CREDENTIALS_REFUSED');
    },
    async create(account: CourierAccount, parcel: CourierParcel): Promise<CreatedParcel> {
      const [firstname, ...rest] = parcel.recipientName.trim().split(/\s+/);
      const { status, body } = await call(fetcher, `${base}/parcels/`, {
        method: 'POST',
        headers: headers(account.credentials),
        body: JSON.stringify([
          {
            order_id: parcel.reference,
            from_wilaya_name: account.fromWilayaName ?? '',
            firstname: firstname ?? parcel.recipientName,
            familyname: rest.join(' ') || firstname || parcel.recipientName,
            contact_phone: parcel.phone,
            address: parcel.address,
            to_wilaya_name: parcel.wilayaName,
            // A stop-desk parcel goes to the office's own commune (avoids a refusal).
            to_commune_name: parcel.stopDesk?.communeName ?? parcel.communeName,
            product_list: parcel.products,
            price: parcel.amountDzd,
            do_insurance: false,
            declared_value: parcel.amountDzd,
            length: 0,
            width: 0,
            height: 0,
            weight: 0,
            freeshipping: false,
            is_stopdesk: parcel.stopDesk !== null,
            ...(parcel.stopDesk ? { stopdesk_id: parcel.stopDesk.id } : {}),
            has_exchange: false,
          },
        ]),
      });
      const reply = (body as Record<string, Record<string, unknown>> | null)?.[parcel.reference];
      const ok = reply?.['success'] === true || reply?.['success'] === 'true';
      const tracking = typeof reply?.['tracking'] === 'string' ? reply['tracking'] : null;
      if (status >= 400 || !ok || tracking === null)
        throw new CourierError('REJECTED', message(reply?.['message']));
      const label = typeof reply?.['label'] === 'string' ? reply['label'] : null;
      return {
        tracking,
        labelUrl: label !== null && label.startsWith('https://') ? label : null,
      };
    },
    async status(account: CourierAccount, tracking: string): Promise<ParcelStatus | null> {
      const { status, body } = await call(
        fetcher,
        `${base}/parcels/${encodeURIComponent(tracking)}`,
        { method: 'GET', headers: headers(account.credentials) },
      );
      if (status === 404) throw new CourierError('NOT_FOUND');
      const parcel = (body as { data?: Record<string, unknown>[] } | null)?.data?.[0];
      const last = message(parcel?.['last_status']);
      return last === null ? null : readStatus('yalidine', last);
    },
    /**
     * Prices from the seller's origin wilaya: the courier's wilayas first (those it does not
     * deliver are recorded as such), then `fees/` per destination wilaya, one at a time until
     * `deadline` or the courier's rate limit (429); the rest is read at the next step.
     */
    async rates(
      account: CourierAccount,
      fromWilaya: number,
      pending: readonly number[] | null,
      deadline: number,
    ): Promise<CourierRateStep> {
      const fetched: Record<string, CourierWilayaRate> = {};
      let left: number[];
      if (pending === null) {
        const { status, body } = await call(fetcher, `${base}/wilayas/`, {
          method: 'GET',
          headers: headers(account.credentials),
        });
        if (status !== 200) throw new CourierError('UNAVAILABLE');
        left = [];
        for (const wilaya of listOf(body)) {
          const id = wilayaNumber(wilaya['id']);
          if (id === null) continue;
          if (truthy(wilaya['is_deliverable'])) left.push(id);
          else fetched[id] = { home: null, desk: null, communes: [] };
        }
        if (left.length === 0 && Object.keys(fetched).length === 0)
          throw new CourierError('UNAVAILABLE');
      } else left = [...pending];
      while (left.length > 0 && Date.now() < deadline) {
        const id = left[0] as number;
        const { status, body } = await call(
          fetcher,
          `${base}/fees/?from_wilaya_id=${fromWilaya}&to_wilaya_id=${id}`,
          { method: 'GET', headers: headers(account.credentials) },
        );
        if (status === 429) break;
        if (status !== 200) throw new CourierError('UNAVAILABLE');
        const perCommune = (body as { per_commune?: unknown } | null)?.per_commune;
        const items =
          perCommune && typeof perCommune === 'object'
            ? (Object.values(perCommune) as Record<string, unknown>[])
            : [];
        fetched[id] = {
          home: null,
          desk: null,
          communes: items
            .flatMap((commune) => {
              const name = message(commune['commune_name'])?.slice(0, 80) ?? null;
              if (name === null) return [];
              const desk =
                commune['express_desk'] ??
                commune['express_stopdesk'] ??
                commune['express_stop_desk'];
              return [{ name, home: dinars(commune['express_home']), desk: dinars(desk) }];
            })
            .slice(0, 300),
        };
        left.shift();
      }
      return { fetched, pending: left };
    },
    /** Offices in a wilaya (`centers/?wilaya_id=`, the wilaya number). */
    async stopDesks(account: CourierAccount, wilayaCode: string): Promise<StopDesk[]> {
      const { status, body } = await call(
        fetcher,
        `${base}/centers/?wilaya_id=${Number(wilayaCode)}`,
        { method: 'GET', headers: headers(account.credentials) },
      );
      if (status !== 200) throw new CourierError('UNAVAILABLE');
      const list = (body as { data?: unknown } | null)?.data ?? body;
      return (Array.isArray(list) ? (list as Record<string, unknown>[]) : [])
        .flatMap((center) => {
          const id = center['center_id'];
          const name = message(center['name'])?.slice(0, 120) ?? null;
          const communeName = message(center['commune_name'])?.slice(0, 80) ?? null;
          const key = typeof id === 'number' || typeof id === 'string' ? String(id) : '';
          if (!/^[0-9A-Za-z_-]{1,40}$/.test(key) || name === null || communeName === null)
            return [];
          return [{ id: key, name, address: message(center['address']), communeName }];
        })
        .slice(0, 200);
    },
  };
}

/** EcoTrack (DHD and other couriers on `<name>.ecotrack.dz`), Bearer token. */
export function ecotrack(fetcher: HttpFetch = fetch) {
  const base = (account: CourierAccount) => {
    if (account.host === null || !validEcotrackHost(account.host))
      throw new CourierError('CREDENTIALS_REFUSED');
    return `https://${account.host}/api/v1`;
  };
  const headers = (credentials: CourierCredentials) => ({
    authorization: `Bearer ${credentials.token}`,
    accept: 'application/json',
    'content-type': 'application/json',
  });
  return {
    async check(account: CourierAccount): Promise<void> {
      const { status } = await call(fetcher, `${base(account)}/get/wilayas`, {
        method: 'GET',
        headers: headers(account.credentials),
      });
      if (status !== 200) throw new CourierError('CREDENTIALS_REFUSED');
    },
    async create(account: CourierAccount, parcel: CourierParcel): Promise<CreatedParcel> {
      const { status, body } = await call(fetcher, `${base(account)}/create/order`, {
        method: 'POST',
        headers: headers(account.credentials),
        body: JSON.stringify({
          reference: parcel.reference,
          nom_client: parcel.recipientName,
          telephone: parcel.phone.replace(/\D/g, ''),
          adresse: parcel.address,
          commune: parcel.communeName,
          code_wilaya: Number(parcel.wilayaCode),
          montant: parcel.amountDzd,
          produit: parcel.products,
          ...(parcel.note ? { remarque: parcel.note } : {}),
          type: 1,
          stop_desk: 0,
        }),
      });
      const reply = (body ?? {}) as Record<string, unknown>;
      // The tracking field is unconfirmed: read the documented candidates in order.
      const data = (reply['data'] ?? {}) as Record<string, unknown>;
      const tracking = [reply['tracking'], data['tracking'], reply['tracking_number']].find(
        (value): value is string => typeof value === 'string' && value.trim() !== '',
      );
      if (status >= 400 || reply['success'] === false || tracking === undefined)
        throw new CourierError('REJECTED', message(reply['message']));
      return { tracking, labelUrl: null };
    },
    async status(account: CourierAccount, tracking: string): Promise<ParcelStatus | null> {
      const { status, body } = await call(
        fetcher,
        `${base(account)}/get/tracking/info?tracking=${encodeURIComponent(tracking)}`,
        { method: 'GET', headers: headers(account.credentials) },
      );
      if (status === 404 || status === 422) throw new CourierError('NOT_FOUND');
      const activity = (body as { activity?: Record<string, unknown>[] } | null)?.activity;
      const last = message(activity?.at(-1)?.['status']);
      return last === null ? null : readStatus('ecotrack', last);
    },
    /**
     * One price per wilaya (`get/fees`, `livraison`: `tarif`, `tarif_stopdesk`; 0 = none). A
     * wilaya missing from the answer is not delivered.
     */
    async rates(account: CourierAccount): Promise<CourierRateStep> {
      const { status, body } = await call(fetcher, `${base(account)}/get/fees`, {
        method: 'GET',
        headers: headers(account.credentials),
      });
      const list = (body as { livraison?: unknown } | null)?.livraison;
      if (status !== 200 || !Array.isArray(list)) throw new CourierError('UNAVAILABLE');
      const fetched: Record<string, CourierWilayaRate> = {};
      for (let id = 1; id <= 58; id += 1) fetched[id] = { home: null, desk: null, communes: null };
      for (const wilaya of list as Record<string, unknown>[]) {
        const id = wilayaNumber(wilaya['wilaya_id']);
        if (id !== null)
          fetched[id] = {
            home: dinars(wilaya['tarif']),
            desk: dinars(wilaya['tarif_stopdesk']),
            communes: null,
          };
      }
      return { fetched, pending: [] };
    },
    /**
     * Not offered yet: the two open-source clients disagree on how EcoTrack creates a stop-desk
     * order (COURIERS.md). Home delivery only until checked with a real account.
     */
    async stopDesks(): Promise<StopDesk[]> {
      return [];
    },
  };
}

export type CourierAdapter = ReturnType<typeof yalidine>;

/** The adapter for a provider (one fetch for both, injectable in tests). */
export function adapterFor(provider: CourierProvider, fetcher: HttpFetch = fetch): CourierAdapter {
  return provider === 'yalidine' ? yalidine(fetcher) : ecotrack(fetcher);
}
