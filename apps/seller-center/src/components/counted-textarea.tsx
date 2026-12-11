'use client';
import { useState, type TextareaHTMLAttributes } from 'react';
import { lang, type Locale } from '@/lib/i18n';

/**
 * A text box with a minimum length (owner, 2026-12-11: nothing is saved without the required
 * characters). The browser refuses the form until it is long enough, and a counter shows
 * where the seller stands; the API checks the same minimum.
 */
export function CountedTextarea({
  min,
  locale,
  defaultValue,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'defaultValue' | 'minLength'> & {
  readonly min: number;
  readonly locale: Locale;
  readonly defaultValue?: string | undefined;
  readonly name: string;
}) {
  const [value, setValue] = useState(defaultValue ?? '');
  const length = value.trim().length;
  const short = length < min;
  const countId = `${props.id ?? props.name}-count`;
  return (
    <>
      <textarea
        {...props}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-describedby={countId}
        // Checked by the browser even for text filled in before (a change, a refused form).
        ref={(el) => {
          el?.setCustomValidity(
            short
              ? lang(
                  locale,
                  `Au moins ${min} caractères (${length} pour l’instant).`,
                  `${min} حرفًا على الأقل (${length} حاليًا).`,
                  `At least ${min} characters (${length} so far).`,
                )
              : '',
          );
        }}
      />
      <span id={countId} className={`char-count${short ? '' : ' is-ok'}`} aria-live="polite">
        {length} / {min}
        {short ? '' : ' ✓'}
      </span>
    </>
  );
}
