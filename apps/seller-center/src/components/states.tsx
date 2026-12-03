import Link from 'next/link';
import { copy, href, lang, type Locale } from '@/lib/i18n';
import { LockKey, WifiSlash } from '@phosphor-icons/react/dist/ssr';
import { SellerApiError } from '@/lib/api';
import { AdminApiError } from '@/lib/admin';
import { AuthApiError } from '@/lib/auth';

export function ServiceState({
  error,
  locale,
  retryPath,
}: {
  readonly error: unknown;
  readonly locale: Locale;
  readonly retryPath: string;
}) {
  const t = copy[locale];
  // Both API clients report a refused session or missing permission the same way.
  const access =
    (error instanceof SellerApiError ||
      error instanceof AdminApiError ||
      error instanceof AuthApiError) &&
    ['unauthorized', 'forbidden'].includes(error.code);
  const forbidden =
    (error instanceof SellerApiError ||
      error instanceof AdminApiError ||
      error instanceof AuthApiError) &&
    error.code === 'forbidden';
  const StateIcon = access ? LockKey : WifiSlash;
  return (
    <section className="empty-state service-state" role="status">
      <span className="service-state__icon">
        <StateIcon size={24} aria-hidden="true" />
      </span>
      <h2>
        {forbidden
          ? lang(locale, 'Accès réservé', 'وصول مقيد', 'Restricted access')
          : access
            ? t.accessTitle
            : t.errorTitle}
      </h2>
      <p>
        {forbidden
          ? lang(
              locale,
              'Votre rôle ne permet pas de consulter cette section.',
              'دورك لا يسمح بعرض هذا القسم.',
              'Your role does not have access to this section.',
            )
          : access
            ? t.accessBody
            : t.unavailable}
      </p>
      <Link className="button secondary" href={href(access ? '/' : retryPath, locale)}>
        {access ? t.reconnect : t.retry}
      </Link>
    </section>
  );
}
