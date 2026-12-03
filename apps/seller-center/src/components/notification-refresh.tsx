'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Keep the shared notification count current without interrupting active forms. */
export function NotificationRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.closest('form')) return;
      router.refresh();
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router]);
  return null;
}
