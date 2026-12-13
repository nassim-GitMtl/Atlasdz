'use client';
import { useEffect } from 'react';

/** Messages a form shows when it answers (saved, error, status). */
const MESSAGE =
  '[role="status"], [role="alert"], .notice, .saved-note, .reject-reason, .form-result';

/**
 * Every action says what happened, on a phone too (owner, 2026-12-12): while a form is sent its
 * button reads « Envoi… », and when a message appears out of sight it is scrolled into view.
 */
export function FormFeedback({ sending }: { readonly sending: string }) {
  useEffect(() => {
    let submittedAt = 0;
    let button: HTMLButtonElement | null = null;
    const release = () => {
      if (button) {
        delete button.dataset['sending'];
        button.removeAttribute('data-sending-label');
      }
      button = null;
    };
    const onSubmit = (event: SubmitEvent) => {
      submittedAt = Date.now();
      release();
      const submitter = event.submitter;
      if (submitter instanceof HTMLButtonElement) {
        button = submitter;
        button.dataset['sending'] = '1';
        button.setAttribute('data-sending-label', sending);
      }
      // A message that comes back unchanged is still brought into view.
      window.setTimeout(release, 20_000);
    };
    const show = (element: Element) => {
      const box = element.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight)
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('form-feedback-flash');
      window.setTimeout(() => element.classList.remove('form-feedback-flash'), 1600);
    };
    const observer = new MutationObserver((records) => {
      if (Date.now() - submittedAt > 20_000) return;
      for (const record of records) {
        const nodes = [...record.addedNodes].filter((n): n is Element => n instanceof Element);
        if (record.type === 'characterData' && record.target.parentElement)
          nodes.push(record.target.parentElement);
        for (const node of nodes) {
          const message = node.matches(MESSAGE) ? node : node.querySelector(MESSAGE);
          if (message && message.textContent?.trim()) {
            release();
            submittedAt = 0;
            show(message);
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener('submit', onSubmit, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('submit', onSubmit, true);
      release();
    };
  }, [sending]);
  return null;
}
