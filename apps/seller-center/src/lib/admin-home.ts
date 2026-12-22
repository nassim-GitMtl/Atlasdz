/** Admin home (owner, 2026-12-22, mockup « Admin · Accueil »). */
const URGENT = new Set(['lateOrders', 'reports', 'escalations']);

/** A queue shown in red: something waits that hurts customers if it stays. */
export const isUrgent = (key: string, count: number) => count > 0 && URGENT.has(key);

/** The latest `count` items by a date, newest first (the list itself is not changed). */
export const newest = <T>(items: readonly T[], at: (item: T) => string, count = 3): T[] =>
  [...items].sort((a, b) => at(b).localeCompare(at(a))).slice(0, count);
