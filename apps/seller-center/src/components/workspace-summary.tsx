import type { ReactNode } from 'react';

/** Real page totals, presented consistently across seller and staff workspaces. */
export function WorkspaceSummary({
  items,
}: {
  readonly items: readonly {
    readonly label: string;
    readonly value: ReactNode;
    readonly tone?: 'good' | 'wait' | 'bad';
  }[];
}) {
  return (
    <dl className="workspace-summary">
      {items.map((item) => (
        <div
          key={item.label}
          className={
            item.tone ? `workspace-summary__item is-${item.tone}` : 'workspace-summary__item'
          }
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
