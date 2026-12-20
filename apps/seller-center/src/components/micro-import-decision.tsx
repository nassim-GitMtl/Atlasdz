'use client';

import { useActionState } from 'react';
import { refuseMicroImportAction, verifyMicroImportAction } from '@/app/admin/actions';
import { lang, type Locale } from '@/lib/i18n';

/** Staff decision on a shop's micro-importation documents. */
export function MicroImportDecision({
  sellerId,
  locale,
}: {
  readonly sellerId: string;
  readonly locale: Locale;
}) {
  const [verified, verify, verifying] = useActionState(verifyMicroImportAction, {});
  const [refused, refuse, refusing] = useActionState(refuseMicroImportAction, {});
  if (verified.done || refused.done)
    return (
      <p className="notice success" role="status">
        {verified.done
          ? lang(
              locale,
              'Vérifié : le badge est affiché.',
              'تم التحقق: الشارة ظاهرة.',
              'Verified: the badge is shown.',
            )
          : lang(
              locale,
              'Refusé : la boutique voit le motif.',
              'رُفض: يرى المتجر السبب.',
              'Refused: the shop sees the reason.',
            )}
      </p>
    );
  const error = verified.error ?? refused.error;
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
      <form action={verify}>
        <input type="hidden" name="sellerId" value={sellerId} />
        <button className="button" type="submit" disabled={verifying || refusing}>
          {lang(locale, 'Vérifier', 'تحقق', 'Verify')}
        </button>
      </form>
      <form action={refuse} className="profile-decision__refuse">
        <input type="hidden" name="sellerId" value={sellerId} />
        <label>
          {lang(
            locale,
            'Motif du refus (envoyé à la boutique)',
            'سبب الرفض (يُرسل إلى المتجر)',
            'Reason (sent to the shop)',
          )}
          <input name="reason" required minLength={3} maxLength={500} />
        </label>
        <button className="button danger" type="submit" disabled={verifying || refusing}>
          {lang(locale, 'Refuser…', 'رفض…', 'Refuse…')}
        </button>
      </form>
    </div>
  );
}
