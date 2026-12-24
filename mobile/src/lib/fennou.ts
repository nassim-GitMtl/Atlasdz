/**
 * Fennou (فينو), the Atlas DZ fennec. One list of every animation, and the seasonal switch.
 * Identical to apps/customer-web/src/lib/fennou.ts (the site); keep both in step.
 */

/** Every animation in assets/fennou/. `loops` is baked into the file: true plays forever. */
export const FENNOU = {
  'app-opening': { width: 1080, height: 1920, ms: 3720, loops: false },
  'page-loading': { width: 160, height: 160, ms: 1560, loops: true },
  search: { width: 224, height: 224, ms: 920, loops: true },
  'empty-cart': { width: 224, height: 224, ms: 600, loops: true },
  'added-to-cart': { width: 224, height: 224, ms: 920, loops: false },
  checkout: { width: 224, height: 224, ms: 680, loops: false },
  'order-confirmed': { width: 224, height: 224, ms: 920, loops: false },
  'delivery-tracking': { width: 224, height: 224, ms: 680, loops: true },
  offline: { width: 224, height: 224, ms: 920, loops: true },
  'something-went-wrong': { width: 224, height: 224, ms: 920, loops: false },
  wishlist: { width: 224, height: 224, ms: 920, loops: false },
  discounts: { width: 224, height: 224, ms: 920, loops: false },
  'pull-to-refresh': { width: 224, height: 224, ms: 680, loops: true },
  ramadan: { width: 224, height: 224, ms: 800, loops: true },
  eid: { width: 224, height: 224, ms: 980, loops: false },
  'independence-day': { width: 224, height: 224, ms: 680, loops: true },
  'match-day': { width: 224, height: 224, ms: 920, loops: true },
} as const;

export type FennouVariant = keyof typeof FENNOU;

export const SEASONS = ['ramadan', 'eid', 'independence-day', 'match-day'] as const;
export type SeasonId = (typeof SEASONS)[number];

/** A dated window (Ramadan, Eid: set each year), a fixed day every year (MM-DD), or a list of days. */
export type SeasonWindow =
  | { readonly id: SeasonId; readonly from: string; readonly to: string }
  | { readonly id: SeasonId; readonly every: string }
  | { readonly id: SeasonId; readonly dates: readonly string[] };

export interface FennouConfig {
  /** false hides Fennou everywhere; every screen keeps working without him. */
  readonly enabled: boolean;
  /** auto follows the dates, off never shows a seasonal Fennou, a season id forces it. */
  readonly seasonal: 'auto' | 'off' | SeasonId;
  /** First listed wins when two overlap, so only one seasonal Fennou is ever shown. */
  readonly seasons: readonly SeasonWindow[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_DAY = /^\d{2}-\d{2}$/;
const isSeason = (value: unknown): value is SeasonId => SEASONS.includes(value as SeasonId);

function parseWindow(raw: unknown): SeasonWindow | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (!isSeason(item.id)) return null;
  if (typeof item.from === 'string' && typeof item.to === 'string') {
    return DAY.test(item.from) && DAY.test(item.to) && item.from <= item.to
      ? { id: item.id, from: item.from, to: item.to }
      : null;
  }
  if (typeof item.every === 'string') {
    return MONTH_DAY.test(item.every) ? { id: item.id, every: item.every } : null;
  }
  if (Array.isArray(item.dates)) {
    const dates = item.dates.filter(
      (date): date is string => typeof date === 'string' && DAY.test(date),
    );
    return dates.length ? { id: item.id, dates } : null;
  }
  return null;
}

/** Anything unreadable falls back to the standard Fennou with no season. */
export function parseFennouConfig(raw: unknown): FennouConfig {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const seasonal = value.seasonal === 'off' || isSeason(value.seasonal) ? value.seasonal : 'auto';
  const seasons = Array.isArray(value.seasons)
    ? value.seasons.map(parseWindow).filter((window): window is SeasonWindow => window !== null)
    : [];
  return { enabled: value.enabled !== false, seasonal, seasons };
}

/** Today's date (YYYY-MM-DD) in Algiers. */
export function algiersDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Algiers',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** The one seasonal Fennou to show today, or null for the standard one. */
export function activeSeason(config: FennouConfig, now: Date): SeasonId | null {
  if (!config.enabled || config.seasonal === 'off') return null;
  if (config.seasonal !== 'auto') return config.seasonal;
  const today = algiersDate(now);
  const found = config.seasons.find((window) => {
    if ('every' in window) return today.slice(5) === window.every;
    if ('dates' in window) return window.dates.includes(today);
    return window.from <= today && today <= window.to;
  });
  return found?.id ?? null;
}
