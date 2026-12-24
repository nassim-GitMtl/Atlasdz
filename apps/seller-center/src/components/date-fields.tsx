'use client';

import { useEffect } from 'react';

/** A click anywhere on a date field opens its calendar, not only on the small icon. */
export function DateFields() {
  useEffect(() => {
    const open = (event: MouseEvent) => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement) || field.type !== 'date') return;
      if (field.disabled || field.readOnly) return;
      try {
        field.showPicker();
      } catch {
        // An older browser: its own icon still opens the calendar.
      }
    };
    document.addEventListener('click', open);
    return () => document.removeEventListener('click', open);
  }, []);
  return null;
}
