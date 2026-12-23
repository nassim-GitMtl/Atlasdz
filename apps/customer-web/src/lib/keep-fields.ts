import { startTransition, type FormEvent } from 'react';

/**
 * Sends a form without React's automatic reset after the action. That reset puts every list
 * back on its first option, whatever the page's own state says: after a refused order the buyer
 * saw another wilaya, and a second try would have sent another commune (found 2026-12-23).
 * Keep `action={action}` on the form too: it still works before the page is interactive.
 */
export const keepFields =
  (action: (data: FormData) => void) =>
  (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => action(data));
  };
