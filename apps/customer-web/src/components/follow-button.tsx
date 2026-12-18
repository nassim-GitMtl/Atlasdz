'use client';

import { useActionState } from 'react';
import { followAction } from '@/app/following/actions';
import { lang, localizedHref, type Locale } from '@/lib/i18n';

/** Follow a shop (owner, 2026-12-18); signed-out visitors are sent to sign in. */
export function FollowButton({
  shop,
  following,
  signedIn,
  locale,
}: {
  readonly shop: string;
  readonly following: boolean;
  readonly signedIn: boolean;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(followAction, { following });
  const on = state.following ?? following;
  if (!signedIn)
    return (
      <a
        className="button button--secondary"
        href={localizedHref('/login', locale, { next: `/store/${shop}` })}
      >
        {lang(locale, 'Suivre la boutique', 'تابع المتجر', 'Follow the shop')}
      </a>
    );
  return (
    <form action={action} className="follow-form">
      <input type="hidden" name="shop" value={shop} />
      <input type="hidden" name="follow" value={on ? '0' : '1'} />
      <button
        className={on ? 'button button--secondary' : 'button button--primary'}
        type="submit"
        disabled={pending}
        aria-pressed={on}
      >
        {on
          ? lang(locale, 'Suivie ✓', 'متابَع ✓', 'Following ✓')
          : lang(locale, 'Suivre la boutique', 'تابع المتجر', 'Follow the shop')}
      </button>
      {state.error && (
        <span role="alert" className="form-error">
          {lang(locale, 'Réessayez.', 'أعد المحاولة.', 'Try again.')}
        </span>
      )}
    </form>
  );
}
