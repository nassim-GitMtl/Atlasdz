import { useCallback, useState } from 'react';

/**
 * Save buttons (owner, 2026-12-21): grey « ✓ Enregistré » while the form matches what was last
 * loaded or saved, open again as soon as something changes.
 *
 * `values` are the form's current values; `ready` is false until they hold what was loaded
 * (and stays false for something new, never saved).
 * Call `markSaved(sent)` after a successful save, with the values that were sent.
 */
export function useSaved(values: unknown, ready = true) {
  const key = JSON.stringify(values);
  const [base, setBase] = useState<string | null>(ready ? key : null);
  // The first time the loaded values are in place, they count as saved.
  if (ready && base === null) setBase(key);
  const markSaved = useCallback((sent: unknown) => setBase(JSON.stringify(sent)), []);
  return { saved: base === key, markSaved, values };
}
