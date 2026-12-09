'use client';

import { useReportWebVitals } from 'next/web-vitals';
import { useEffect, useRef } from 'react';

type Metric = { name: string; value: number };
const KEPT = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);

/**
 * Real-user speed: the page load's timings are sent once, when the page is hidden or left, to
 * /api/vitals (forwarded to the API, which keeps only daily counts per page kind).
 */
export function SpeedReporter({ app }: { readonly app: 'SHOP' | 'SELLER' }) {
  const metrics = useRef(new Map<string, number>());
  const path = useRef<string | null>(null);
  const sent = useRef(false);

  useReportWebVitals((metric: Metric) => {
    if (!KEPT.has(metric.name)) return;
    path.current ??= window.location.pathname;
    metrics.current.set(metric.name, metric.value);
  });

  useEffect(() => {
    // Leaving the page (pagehide) sends at once; switching tabs sends once the page is hidden.
    const send = (event: Event) => {
      if (event.type !== 'pagehide' && document.visibilityState !== 'hidden') return;
      if (sent.current || metrics.current.size === 0) return;
      sent.current = true;
      const body = JSON.stringify({
        app,
        path: (path.current ?? window.location.pathname).slice(0, 300),
        device: window.matchMedia('(max-width: 760px), (pointer: coarse)').matches
          ? 'PHONE'
          : 'COMPUTER',
        metrics: [...metrics.current].map(([name, value]) => ({ name, value })),
      });
      try {
        navigator.sendBeacon('/api/vitals', new Blob([body], { type: 'application/json' }));
      } catch {
        // Speed figures are best effort.
      }
    };
    document.addEventListener('visibilitychange', send);
    window.addEventListener('pagehide', send);
    return () => {
      document.removeEventListener('visibilitychange', send);
      window.removeEventListener('pagehide', send);
    };
  }, [app]);

  return null;
}
