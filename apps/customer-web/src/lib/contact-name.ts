/** Checkout asks first and last name (owner, 2026-12-20); the order keeps one delivery name. */
export function splitName(full: string): { first: string; last: string } {
  const [first = '', ...rest] = full.trim().split(/\s+/);
  return { first, last: rest.join(' ') };
}

export const joinName = (first: string, last: string) => `${first.trim()} ${last.trim()}`.trim();
