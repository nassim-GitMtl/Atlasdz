/** A promotion ending within this many hours is a « Vente flash » (owner, 2026-12-18), as on the site. */
export const FLASH_SALE_HOURS = 48;

/** Whether a promotion ending at endsAt is a flash sale at the instant now. */
export function isFlashSale(endsAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!endsAt) return false;
  const left = Date.parse(endsAt) - now;
  return left > 0 && left <= FLASH_SALE_HOURS * 3_600_000;
}

/** Time left as h:mm:ss, or null once it has ended. */
export function timeLeft(endsAt: string, now: number = Date.now()): string | null {
  const left = Math.floor((Date.parse(endsAt) - now) / 1000);
  if (!(left > 0)) return null;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${Math.floor(left / 3600)}:${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}`;
}
