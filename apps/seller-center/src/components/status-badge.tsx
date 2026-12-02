import type { Icon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { Locale } from '@/lib/i18n';
import { statusLabel } from '@/lib/status-labels';

/** A status as a word with a coloured dot (never the raw code). */
export function StatusBadge({ code, locale }: { readonly code: string; readonly locale: Locale }) {
  const { label, tone } = statusLabel(code, locale);
  return <span className={`badge badge--${tone}`}>{label}</span>;
}

/** An empty list: an icon, what it means, and optionally what to do. */
export function EmptyState({
  icon: EmptyIcon,
  title,
  children,
}: {
  readonly icon: Icon;
  readonly title: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <EmptyIcon aria-hidden="true" size={32} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
