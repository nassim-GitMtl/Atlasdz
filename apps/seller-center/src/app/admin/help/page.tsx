import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { TeamTicketList } from '@/components/team-tickets';
import { listTeamTickets } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/**
 * « Messages » (owner, 2026-12-22): shops' « Aide Atlas » requests and customers' « Contactez-nous »
 * messages, to handle first or all, for everyone, customers or shops.
 */
export default async function AdminHelp({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const all = query.view === 'all';
  const who = query.who === 'CUSTOMER' || query.who === 'SELLER' ? query.who : undefined;
  const link = (view: string | undefined, kind: string | undefined) => {
    const params = new URLSearchParams({
      ...(view ? { view } : {}),
      ...(kind ? { who: kind } : {}),
    });
    return href(`/admin/help${params.size > 0 ? `?${params.toString()}` : ''}`, locale);
  };
  const result = await listTeamTickets(token, true, all ? undefined : 'OPEN', who)
    .then((list) => ({ list, error: undefined }))
    .catch((error: unknown) => ({ list: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/admin/help" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Messages', 'الرسائل', 'Messages')}</h1>
          <p>
            {lang(
              locale,
              'Les clients écrivent depuis « Contactez-nous », les boutiques depuis « Aide Atlas ». Pour écrire à une boutique, ouvrez sa fiche.',
              'يكتب الزبائن من «اتصل بنا» والمتاجر من «مساعدة أطلس». لمراسلة متجر، افتح بطاقته.',
              'Customers write from « Contact us », shops from « Atlas help ». To write to a shop, open its page.',
            )}
          </p>
        </div>
        <Link className="button button--secondary" href={href('/admin/sellers', locale)}>
          {lang(locale, 'Écrire à une boutique', 'راسل متجرًا', 'Write to a shop')}
        </Link>
      </div>
      <nav className="tabs" aria-label={lang(locale, 'Qui écrit', 'من يكتب', 'Who writes')}>
        {(
          [
            [undefined, lang(locale, 'Tout', 'الكل', 'Everyone')],
            ['CUSTOMER', lang(locale, 'Clients', 'الزبائن', 'Customers')],
            ['SELLER', lang(locale, 'Boutiques', 'المتاجر', 'Shops')],
          ] as const
        ).map(([kind, label]) => (
          <Link
            key={kind ?? 'all'}
            className={`tab ${who === kind ? 'is-current' : ''}`}
            aria-current={who === kind ? 'page' : undefined}
            href={link(all ? 'all' : undefined, kind)}
          >
            {label}
          </Link>
        ))}
      </nav>
      <nav className="tabs" aria-label={lang(locale, 'Filtre', 'تصفية', 'Filter')}>
        <Link
          className={`tab ${all ? '' : 'is-current'}`}
          aria-current={all ? undefined : 'page'}
          href={link(undefined, who)}
        >
          {lang(locale, 'À traiter', 'بانتظار المعالجة', 'To handle')}
        </Link>
        <Link
          className={`tab ${all ? 'is-current' : ''}`}
          aria-current={all ? 'page' : undefined}
          href={link('all', who)}
        >
          {lang(locale, 'Toutes', 'الكل', 'All')}
        </Link>
      </nav>
      {result.list ? (
        <TeamTicketList tickets={result.list.items} locale={locale} staff />
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/help" />
      )}
    </Shell>
  );
}
