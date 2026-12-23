import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AssignRoleForm } from '@/components/role-forms';
import { roleName } from '@/lib/role-copy';
import { listRoles } from '@/lib/roles';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { InviteStaffForm, RemoveStaffForm } from '@/components/staff-forms';
import { AdminApiError, getStaff } from '@/lib/admin';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';
import { staffCopy } from '@/lib/staff-copy';
import { WorkspaceSummary } from '@/components/workspace-summary';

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
  const [result, roles] = await Promise.all([
    getStaff(token)
      .then((data) => ({ items: data.items, error: undefined }))
      .catch((error: unknown) => ({ items: undefined, error })),
    listRoles('staff', token).catch(() => null),
  ]);
  // The roles a staff member can get: the default one and the administrator's custom roles.
  const choices = (roles?.items ?? [])
    .filter((role) => role.kind !== 'FULL' && role.id !== null)
    .map((role) => ({ id: role.id as string, name: roleName('staff', role, locale) }));
  const forbidden = result.error instanceof AdminApiError && result.error.code === 'forbidden';
  return (
    <Shell locale={locale} currentPath="/admin/staff" signedIn>
      <div className="page-heading">
        <div>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
        {!forbidden && (
          <Link className="button secondary" href={href('/admin/roles', locale)}>
            {lang(locale, 'Gérer les rôles', 'إدارة الأدوار', 'Manage roles')}
          </Link>
        )}
      </div>
      {forbidden ? (
        <p className="notice" role="status">
          {t.adminOnly}
        </p>
      ) : result.items === undefined ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/staff" />
      ) : (
        <>
          <WorkspaceSummary
            items={[
              { label: t.member, value: result.items.length },
              { label: t.active, value: result.items.filter((m) => m.active).length, tone: 'good' },
              {
                label: t.invited,
                value: result.items.filter((m) => !m.active).length,
                tone: 'wait',
              },
            ]}
          />
          <section className="panel" aria-labelledby="staff-list">
            <h2 id="staff-list" className="sr-only">
              {t.title}
            </h2>
            <div className="table-scroll">
              <table className="data-table data-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t.member}</th>
                    <th scope="col">{t.role}</th>
                    <th scope="col">{t.state}</th>
                    <th scope="col">{t.sinceCol}</th>
                    <th scope="col">
                      <span className="sr-only">{t.remove}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((member) => (
                    <tr key={member.userId}>
                      <td>
                        <span className="entity">
                          <span className="entity-mark" aria-hidden="true">
                            {member.email.slice(0, 1).toUpperCase()}
                          </span>
                          <strong>{member.email}</strong>
                        </span>
                      </td>
                      <td data-label={t.role}>
                        {member.role === 'STAFF' && member.roleId && choices.length > 1 ? (
                          <AssignRoleForm
                            space="staff"
                            userId={member.userId}
                            email={member.email}
                            current={member.roleId}
                            roles={choices}
                            locale={locale}
                          />
                        ) : (
                          <span
                            className={`badge badge--plain ${member.role === 'ADMIN' ? 'badge--action' : ''}`}
                          >
                            {member.role === 'ADMIN' ? t.admin : (member.roleName ?? t.staff)}
                          </span>
                        )}
                      </td>
                      <td data-label={t.state}>
                        <span className={`badge badge--${member.active ? 'good' : 'wait'}`}>
                          {member.active ? t.active : t.invited}
                        </span>
                      </td>
                      <td className="muted" data-label={t.sinceCol}>
                        {orderDate(member.since, locale)}
                      </td>
                      <td className="end">
                        {member.role === 'STAFF' && (
                          <RemoveStaffForm locale={locale} userId={member.userId} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel panel--pad" aria-labelledby="staff-invite">
            <h2 id="staff-invite" className="panel-title">
              {t.inviteTitle}
            </h2>
            <InviteStaffForm locale={locale} />
          </section>
        </>
      )}
    </Shell>
  );
}
