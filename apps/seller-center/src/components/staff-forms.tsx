'use client';
import { useActionState, useState } from 'react';
import {
  inviteStaffAction,
  removeStaffAction,
  type AdminState,
  type InviteStaffState,
} from '@/app/admin/actions';
import { copy, type Locale } from '@/lib/i18n';
import { staffCopy } from '@/lib/staff-copy';

/** Creates the one-time invitation link the administrator hands to a new team member. */
export function InviteStaffForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState<InviteStaffState, FormData>(
    inviteStaffAction,
    {},
  );
  const [copied, setCopied] = useState(false);
  const t = staffCopy[locale];
  return (
    <form action={action} className="offer-form">
      {state.error && (
        <p className="notice error" role="alert">
          {state.reason === 'conflict'
            ? t.conflict
            : state.reason === 'full'
              ? t.full
              : state.error === 'csrf'
                ? copy[locale].csrf
                : copy[locale][state.error]}
        </p>
      )}
      {state.link && (
        <div className="notice success" role="status">
          <p>
            <strong>{t.linkReady}</strong> — {state.email}
          </p>
          <p>{t.linkHelp}</p>
          <input
            readOnly
            value={state.link}
            aria-label={t.linkReady}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            type="button"
            className="button secondary small"
            onClick={() =>
              void navigator.clipboard.writeText(state.link ?? '').then(() => setCopied(true))
            }
          >
            {copied ? t.copied : t.copy}
          </button>
        </div>
      )}
      <div className="field">
        <label htmlFor="staff-email">{t.email}</label>
        <input id="staff-email" name="email" type="email" required maxLength={254} />
      </div>
      <div className="field">
        <label htmlFor="staff-locale">{t.language}</label>
        <select id="staff-locale" name="locale" defaultValue={locale}>
          <option value="fr">Français</option>
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </div>
      <button className="button" disabled={pending}>
        {pending ? t.inviting : t.invite}
      </button>
    </form>
  );
}

export function RemoveStaffForm({
  locale,
  userId,
}: {
  readonly locale: Locale;
  readonly userId: string;
}) {
  const [state, action, pending] = useActionState<AdminState, FormData>(removeStaffAction, {});
  const t = staffCopy[locale];
  if (state.done)
    return (
      <p className="notice success" role="status">
        {t.removed}
      </p>
    );
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      {state.error && (
        <p className="notice error" role="alert">
          {state.error === 'csrf' ? copy[locale].csrf : copy[locale][state.error]}
        </p>
      )}
      <p className="muted">{t.removeConfirm}</p>
      <button className="button danger small" disabled={pending}>
        {t.remove}
      </button>
    </form>
  );
}
