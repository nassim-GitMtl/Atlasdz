import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { InviteStaffForm, RemoveStaffForm } from '@/components/staff-forms';
import { AdminApiError, getStaff } from '@/lib/admin';
import { href, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';
import { staffCopy } from '@/lib/staff-copy';

/** The administrator's team page: who can approve, invitation links, removal. */
export default async function AdminStaff({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const t = staffCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getStaff(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const forbidden = result.error instanceof AdminApiError && result.error.code === 'forbidden';
  return (
    <Shell locale={locale} currentPath="/admin/staff" signedIn>
      <div className="page-heading">
        <div>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
      </div>
      {forbidden ? (
        <p className="notice" role="status">
          {t.adminOnly}
        </p>
      ) : result.items === undefined ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/staff" />
      ) : (
        <>
          <section className="panel" aria-labelledby="staff-list">
            <h2 id="staff-list" className="sr-only">
              {t.title}
            </h2>
            <ul className="plain-list panel-list">
              {result.items.map((member) => (
                <li key={member.userId}>
                  <p>
                    <strong>{member.email}</strong>{' '}
                    <span className="badge">{member.role === 'ADMIN' ? t.admin : t.staff}</span>{' '}
                    <span className="badge">{member.active ? t.active : t.invited}</span>
                  </p>
                  <p className="muted">
                    {t.since} {orderDate(member.since, locale)}
                  </p>
                  {member.role === 'STAFF' && (
                    <RemoveStaffForm locale={locale} userId={member.userId} />
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="panel panel--pad" aria-labelledby="staff-invite">
            <h2 id="staff-invite">{t.inviteTitle}</h2>
            <InviteStaffForm locale={locale} />
          </section>
        </>
      )}
    </Shell>
  );
}
