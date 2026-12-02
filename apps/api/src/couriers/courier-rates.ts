import type { DeliveryDestination } from '@atlas/contracts';
import type { CourierWilayaRate } from './couriers.js';

/** A wilaya's rate from the courier's prices (minor units: centimes). */
export interface PlannedWilaya {
  readonly destinationId: string;
  readonly code: string;
  readonly enabled: boolean;
  readonly feeMinor: number;
  /** Stop desk price, or null when the courier has no office there. */
  readonly deskMinor: number | null;
}

/** A commune's rate: its own price, off, or the wilaya's price. */
export interface PlannedCommune {
  readonly destinationId: string;
  readonly enabled: boolean;
  readonly feeMinor: number;
  readonly useWilayaRate: boolean;
}

export interface RatePlan {
  readonly wilayas: readonly PlannedWilaya[];
  readonly communes: readonly PlannedCommune[];
  /** Communes the courier's list does not name (switched off, for the seller to check). */
  readonly unmatched: readonly { readonly destinationId: string; readonly name: string }[];
  readonly summary: {
    readonly wilayasServed: number;
    readonly wilayasOff: number;
    readonly communesServed: number;
    readonly communesOff: number;
    readonly ownPrice: number;
    readonly unmatched: number;
    readonly stopDesks: number;
  };
}

/**
 * A commune name for matching: no accents, case, spaces or punctuation (« Aïn El-Turk » and
 * « AIN EL TURK » match; « Oulad » and « Ouled » too). Never fuzzier than that: a name that still
 * differs is reported, not guessed.
 */
export const communeKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\boulad\b/g, 'ouled')
    .replace(/[^a-z0-9]/g, '');

/** The most frequent value (the lowest on a tie), or null for none. */
function mostFrequent(values: readonly number[]): number | null {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: number | null = null;
  for (const [value, count] of counts) {
    const bestCount = best === null ? 0 : (counts.get(best) ?? 0);
    if (count > bestCount || (count === bestCount && best !== null && value < best)) best = value;
  }
  return best;
}

/**
 * The courier's wilaya numbers that can hold a commune: its 2021 statistical code keeps the
 * wilaya it belonged to before 2026 (couriers numbered 58 wilayas), and its current wilaya
 * (a courier that adopted the 69).
 */
function courierWilayas(commune: DeliveryDestination): number[] {
  const before = /^ons2021-(\d{2})\d{2}/.exec(commune.code)?.[1];
  return [...new Set([before, commune.wilaya?.code].filter(Boolean).map(Number))];
}

/**
 * Turns a courier's prices into the seller's delivery settings, per wilaya of the register:
 * the wilaya takes the most common home price of its served communes (and stop desk price);
 * a commune keeps its own price when it differs, is switched off when the courier does not
 * deliver it, or when the courier's list does not name it (reported). With wilaya-level prices
 * (EcoTrack) every commune follows its wilaya.
 */
export function planRates(
  destinations: readonly DeliveryDestination[],
  fetched: Readonly<Record<string, CourierWilayaRate>>,
): RatePlan {
  const index = new Map<number, Map<string, { home: number | null; desk: number | null }>>();
  for (const [id, rate] of Object.entries(fetched))
    if (rate.communes)
      index.set(
        Number(id),
        new Map(rate.communes.map((c) => [communeKey(c.name), { home: c.home, desk: c.desk }])),
      );
  const communes = destinations.filter((d) => d.kind === 'COMMUNE' && d.dataClass === 'reference');
  // The wilayas, from their communes (the destination list names communes only).
  const wilayas = [
    ...new Map(
      communes.flatMap((c) => (c.wilaya ? [[c.wilaya.id, c.wilaya] as const] : [])),
    ).values(),
  ].sort((a, b) => a.code.localeCompare(b.code));
  const plannedWilayas: PlannedWilaya[] = [];
  const plannedCommunes: PlannedCommune[] = [];
  const unmatched: { destinationId: string; name: string }[] = [];
  let communesServed = 0;
  let communesOff = 0;
  let ownPrice = 0;
  for (const wilaya of wilayas) {
    const prices = communes
      .filter((c) => c.wilaya?.id === wilaya.id)
      .map((commune) => {
        const numbers = courierWilayas(commune);
        const perCommune = numbers.find((n) => index.has(n));
        if (perCommune === undefined) {
          // Wilaya-level prices (or the courier said nothing about this wilaya).
          const rate = numbers.map((n) => fetched[n]).find(Boolean);
          return { commune, home: rate?.home ?? null, desk: rate?.desk ?? null, known: true };
        }
        const key = communeKey(commune.name.fr);
        for (const n of numbers) {
          const found = index.get(n)?.get(key);
          if (found) return { commune, home: found.home, desk: found.desk, known: true };
        }
        // The courier lists this wilaya's communes but not this one.
        const listed = (index.get(perCommune)?.size ?? 0) > 0;
        return { commune, home: null, desk: null, known: !listed };
      });
    const served = prices.filter((p) => p.home !== null);
    const fee = mostFrequent(served.map((p) => p.home as number));
    const desk = mostFrequent(
      served.map((p) => p.desk).filter((value): value is number => value !== null),
    );
    plannedWilayas.push({
      destinationId: wilaya.id,
      code: wilaya.code,
      enabled: fee !== null,
      feeMinor: (fee ?? 0) * 100,
      deskMinor: fee !== null && desk !== null ? desk * 100 : null,
    });
    for (const price of prices) {
      if (!price.known)
        unmatched.push({ destinationId: price.commune.id, name: price.commune.name.fr });
      if (price.home === null) {
        communesOff += 1;
        // In a wilaya switched off, the commune follows it (no row of its own needed).
        plannedCommunes.push({
          destinationId: price.commune.id,
          enabled: false,
          feeMinor: 0,
          useWilayaRate: fee === null,
        });
      } else if (price.home !== fee) {
        communesServed += 1;
        ownPrice += 1;
        plannedCommunes.push({
          destinationId: price.commune.id,
          enabled: true,
          feeMinor: price.home * 100,
          useWilayaRate: false,
        });
      } else {
        communesServed += 1;
        plannedCommunes.push({
          destinationId: price.commune.id,
          enabled: true,
          feeMinor: price.home * 100,
          useWilayaRate: true,
        });
      }
    }
  }
  return {
    wilayas: plannedWilayas,
    communes: plannedCommunes,
    unmatched,
    summary: {
      wilayasServed: plannedWilayas.filter((w) => w.enabled).length,
      wilayasOff: plannedWilayas.filter((w) => !w.enabled).length,
      communesServed,
      communesOff,
      ownPrice,
      unmatched: unmatched.length,
      stopDesks: plannedWilayas.filter((w) => w.deskMinor !== null).length,
    },
  };
}
