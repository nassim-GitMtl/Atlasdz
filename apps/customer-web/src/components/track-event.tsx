'use client';

import { useEffect } from 'react';
import { trackEvent } from '@/lib/marketing';

/**
 * Sends one shopping event to the measuring tools that are loaded (owner, 2026-12-20).
 * A purchase is sent once per order, even if the page is opened again.
 */
export function TrackEvent({
  event,
  id,
  valueMinor,
}: {
  readonly event: 'ViewContent' | 'Purchase';
  readonly id: string;
  readonly valueMinor: number;
}) {
  useEffect(() => {
    const key = `atlas.tracked.${event}.${id}`;
    if (event === 'Purchase') {
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, '1');
      } catch {
        // Private mode: send it anyway.
      }
    }
    // The tools load asynchronously: give them a moment.
    const timer = setTimeout(() => trackEvent(event, { id, valueMinor }), 800);
    return () => clearTimeout(timer);
  }, [event, id, valueMinor]);
  return null;
}
