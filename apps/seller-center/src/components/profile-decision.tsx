'use client';

import { useActionState } from 'react';
import { approveProfileAction, refuseProfileAction } from '@/app/admin/actions';
import { lang, type Locale } from '@/lib/i18n';

/** Staff decision on a shop's profile change: publish it, or refuse it with a reason. */
export function ProfileDecision({ id, locale }: { readonly id: string; readonly locale: Locale }) {
  const [approved, approve, approving] = useActionState(approveProfileAction, {});
  const [refused, refuse, refusing] = useActionState(refuseProfileAction, {});
  if (approved.done || refused.done)
    return (
      <p className="notice success" role="status">
        {approved.done
          ? lang(locale, 'Publié.', 'نُشر.', 'Published.')
          : lang(
              locale,
              'Refusé : la boutique voit le motif.',
              'رُفض: يرى المتجر السبب.',
              'Refused: the shop sees the reason.',
            )}
      </p>
    );
  const error = approved.error ?? refused.error;
  return (
    <div className="profile-decision">
      {error && (
        <p className="notice error" role="alert">
          {error === 'invalid'
            ? lang(
                locale,
                'Indiquez un motif (3 caractères au moins).',
                'اكتب سببًا (3 أحرف على الأقل).',
                'Give a reason (3 characters at least).',
              )
            : lang(
                locale,
                'Action impossible. Réessayez.',
                'تعذّر الإجراء. أعد المحاولة.',
                'Could not do it. Try again.',
              )}
        </p>
      )}
      <form action={approve}>
        <input type="hidden" name="id" value={id} />
        <button className="button" type="submit" disabled={approving || refusing}>
          {lang(locale, 'Valider et publier', 'الموافقة والنشر', 'Approve and publish')}
        </button>
      </form>
      <form action={refuse} className="profile-decision__refuse">
        <input type="hidden" name="id" value={id} />
        <label>
          {lang(
            locale,
            'Motif du refus (envoyé à la boutique)',
            'سبب الرفض (يُرسل إلى المتجر)',
            'Reason (sent to the shop)',
          )}
          <input name="reason" required minLength={3} maxLength={500} />
        </label>
        <button className="button danger" type="submit" disabled={approving || refusing}>
          {lang(locale, 'Refuser', 'رفض', 'Refuse')}
        </button>
      </form>
    </div>
  );
}
