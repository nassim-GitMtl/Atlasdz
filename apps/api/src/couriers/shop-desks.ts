import type { Desk, ShopDesks } from '@atlas/contracts';
import type { Pool } from 'pg';
import { communeKey } from './courier-rates.js';
import { courierWilaya } from './platform-couriers.js';
import type { StopDesk } from './couriers.js';

export const SHOP_DESKS = Symbol('SHOP_DESKS');

/** How long a shop's office list is kept, and how long the courier may take to answer. */
const KEEP_MS = 10 * 60_000;
const WAIT_MS = 5_000;

/**
 * The offices offered to the customer (livraison simple, 2026-12-22): those of their commune,
 * else every office of the wilaya, sorted by name. Names come from the courier, never invented.
 */
export function pickDesks(desks: readonly StopDesk[], communeName: string): ShopDesks {
  const sorted = [...desks]
    .map((d) => ({
      id: d.id,
      name: d.name.slice(0, 120),
      address: d.address?.slice(0, 300) ?? null,
      communeName: d.communeName.slice(0, 120),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  if (sorted.length === 0) return { connected: true, scope: 'NONE', items: [] };
  const key = communeKey(communeName);
  const here = sorted.filter((d) => communeKey(d.communeName) === key);
  return here.length > 0
    ? { connected: true, scope: 'COMMUNE', items: here }
    : { connected: true, scope: 'WILAYA', items: sorted };
}

const NOT_CONNECTED: ShopDesks = { connected: false, scope: 'NONE', items: [] };

/** The shop's Yalidine offices for one customer commune, read with the shop's own account. */
export class ShopDeskService {
  private readonly kept = new Map<string, { at: number; desks: StopDesk[] }>();

  public constructor(
    /** The shop's courier offices in a wilaya; null when the shop has no Yalidine account. */
    private readonly source: (sellerId: string, wilayaCode: string) => Promise<StopDesk[] | null>,
    /** The customer's commune (French name) and its courier wilaya code ("16"); null: unknown. */
    private readonly place: (
      destinationId: string,
    ) => Promise<{ communeName: string; wilayaCode: string } | null>,
    private readonly now: () => number = Date.now,
  ) {}

  public async list(sellerId: string, destinationId: string): Promise<ShopDesks> {
    const read = await this.read(sellerId, destinationId);
    return read === null ? NOT_CONNECTED : pickDesks(read.desks, read.communeName);
  }

  /** One office of the customer's wilaya (a wilaya-wide fallback office is valid too). */
  public async find(sellerId: string, destinationId: string, deskId: string): Promise<Desk | null> {
    const read = await this.read(sellerId, destinationId);
    const desk = read?.desks.find((d) => d.id === deskId);
    return desk ? (pickDesks([desk], desk.communeName).items[0] ?? null) : null;
  }

  private async read(sellerId: string, destinationId: string) {
    const place = await this.place(destinationId).catch(() => null);
    if (place === null) return null;
    const key = `${sellerId}:${place.wilayaCode}`;
    const kept = this.kept.get(key);
    if (kept && this.now() - kept.at < KEEP_MS)
      return { desks: kept.desks, communeName: place.communeName };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const desks = await Promise.race([
      this.source(sellerId, place.wilayaCode),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WAIT_MS);
      }),
    ])
      .catch(() => null)
      .finally(() => clearTimeout(timer));
    if (desks === null) return null;
    this.kept.set(key, { at: this.now(), desks });
    return { desks, communeName: place.communeName };
  }
}

/** The customer's commune (French name) and its courier wilaya, two digits; null: unknown. */
export async function shopDeskPlace(database: { pool: Pool }, destinationId: string) {
  const { rows } = await database.pool.query<{ code: string; name: string; wilaya_code: string }>(
    `SELECT c.code, c.name_fr AS name, w.code AS wilaya_code FROM locations.communes c
       JOIN locations.wilayas w ON w.id = c.wilaya_id WHERE c.id = $1`,
    [destinationId],
  );
  const row = rows[0];
  return row
    ? { communeName: row.name, wilayaCode: String(courierWilaya(row)).padStart(2, '0') }
    : null;
}
