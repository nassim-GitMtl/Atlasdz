'use client';

import { Bell } from '@phosphor-icons/react';
import { usePathname } from 'next/navigation';
import { useActionState, useEffect, useOptimistic, useRef, type ReactNode } from 'react';
import { readAllAction } from '@/app/notifications/actions';
import { lang, type Locale } from '@/lib/i18n';

/** The header bell: a panel with the latest order updates (closes outside, on Escape, on navigation). */
export function NotificationBell({
  label,
  count,
  children,
}: {
  readonly label: string;
  readonly count: number;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        menu.open = false;
        menu.querySelector('summary')?.focus();
        return;
      }
      if (!menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details className="bell-menu" ref={ref}>
      <summary aria-label={`${label}${count ? ` (${count})` : ''}`} title={label}>
        <Bell aria-hidden="true" size={22} />
        {count > 0 && (
          <span className="cart-count" aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </summary>
      <div className="bell-panel" role="region" aria-label={label}>
        {children}
      </div>
    </details>
  );
}

/** « Tout marquer comme lu ». */
export function MarkAllRead({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(readAllAction, {});
  // Everything looks read at once (the page's CSS follows data-done); back as it was if the
  // server says no (owner, 2026-12-23).
  const [done, setDone] = useOptimistic(false);
  return (
    <form
      action={(form) => {
        setDone(true);
        action(form);
      }}
      className="mark-all"
      data-done={done ? '' : undefined}
    >
      <button type="submit" className="link-button" disabled={pending}>
        {lang(locale, 'Tout marquer comme lu', 'تحديد الكل كمقروء', 'Mark all as read')}
      </button>
      {state.error && (
        <span role="alert" className="form-error">
          {lang(locale, 'Réessayez.', 'أعد المحاولة.', 'Try again.')}
        </span>
      )}
    </form>
  );
}
