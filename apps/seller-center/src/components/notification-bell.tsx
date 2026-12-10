'use client';

import { Bell } from '@phosphor-icons/react';
import { usePathname } from 'next/navigation';
import { useActionState, useEffect, useRef, type ReactNode } from 'react';
import { readAllAction } from '@/app/notifications/actions';
import { copy, lang, type Locale } from '@/lib/i18n';

/** The bell: opens a panel with the latest notifications (closes outside, on Escape, on navigation). */
export function NotificationBell({
  label,
  count,
  children,
}: {
  readonly label: string;
  readonly count: number | undefined;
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
      <summary
        className="notification-bell"
        aria-label={`${label}${count === undefined ? '' : ` (${count})`}`}
        title={label}
      >
        <Bell size={22} aria-hidden="true" />
        {count !== undefined && count > 0 && (
          <span className="notification-bell__count" aria-hidden="true">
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
  return (
    <form action={action} className="mark-all">
      <button type="submit" className="link-button" disabled={pending}>
        {pending
          ? copy[locale].submitting
          : lang(locale, 'Tout marquer comme lu', 'تحديد الكل كمقروء', 'Mark all as read')}
      </button>
      {state.error && (
        <span className="notice error" role="alert">
          {copy[locale][state.error]}
        </span>
      )}
    </form>
  );
}
