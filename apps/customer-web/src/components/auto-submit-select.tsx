'use client';
import type { ReactNode } from 'react';

/** A select that sends its form as soon as it changes (sort on the search page, R4). */
export function AutoSubmitSelect({
  name,
  defaultValue,
  label,
  children,
}: {
  readonly name: string;
  readonly defaultValue: string;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      aria-label={label}
      onChange={(event) => event.currentTarget.form?.requestSubmit()}
    >
      {children}
    </select>
  );
}
