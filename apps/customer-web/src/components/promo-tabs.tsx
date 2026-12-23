'use client';

import { useState, type ReactNode } from 'react';

/** The home Promotions section's tabs (canvas QMz1gBAU1oMFZ5rHyQ6cPY): one panel shown at once. */
export function PromoTabs({
  label,
  tabs,
}: {
  readonly label: string;
  readonly tabs: readonly {
    readonly id: string;
    readonly label: string;
    readonly panel: ReactNode;
  }[];
}) {
  const [open, setOpen] = useState(tabs[0]?.id ?? '');
  const shown = tabs.find((tab) => tab.id === open) ?? tabs[0];
  return (
    <>
      <div className="promo-section__tabs" role="tablist" aria-label={label}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`promo-tab-${tab.id}`}
            aria-selected={tab.id === shown?.id}
            aria-controls={`promo-panel-${tab.id}`}
            onClick={() => setOpen(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {shown && (
        <div
          className="promo-section__panel"
          role="tabpanel"
          id={`promo-panel-${shown.id}`}
          aria-labelledby={`promo-tab-${shown.id}`}
        >
          {shown.panel}
        </div>
      )}
    </>
  );
}
