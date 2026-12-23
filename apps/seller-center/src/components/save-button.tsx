'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { lang, type Locale } from '@/lib/i18n';

/**
 * Save buttons (owner, 2026-12-21): grey « ✓ Enregistré » while the form holds what was last
 * loaded or saved, open again as soon as a field changes. `result` is the action's state: a new
 * one with `ok` closes the button again; an error leaves it open to retry.
 */
export function SaveButton({
  locale,
  pending,
  result,
  ok,
  className = 'button',
  fresh = false,
  children,
}: {
  readonly locale: Locale;
  readonly pending: boolean;
  readonly result: unknown;
  readonly ok: boolean;
  readonly className?: string;
  /** Something new, never saved: open from the start. */
  readonly fresh?: boolean;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [dirty, setDirty] = useState(fresh);
  const [seen, setSeen] = useState(result);
  if (result !== seen) {
    setSeen(result);
    if (ok) setDirty(false);
  }
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const open = () => setDirty(true);
    // A required field still empty: nothing was ever saved, so the button stays open.
    if (form.querySelector('input:invalid, select:invalid, textarea:invalid')) open();
    // Typed before the page was interactive (slow phone): the change was never heard.
    const typed = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input:not([type=checkbox], [type=radio], [type=file], [type=hidden]), textarea',
    );
    if ([...typed].some((field) => field.value !== field.defaultValue)) open();
    form.addEventListener('input', open);
    form.addEventListener('change', open);
    return () => {
      form.removeEventListener('input', open);
      form.removeEventListener('change', open);
    };
  }, []);
  const saved = !dirty && !pending;
  return (
    <button
      ref={ref}
      className={saved ? `${className} is-saved` : className}
      type="submit"
      disabled={pending || saved}
    >
      {saved ? `✓ ${lang(locale, 'Enregistré', 'تم الحفظ', 'Saved')}` : children}
    </button>
  );
}
