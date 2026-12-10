import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AssignRoleForm } from '@/components/role-forms';
import { roleName } from '@/lib/role-copy';
import { listRoles } from '@/lib/roles';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { InviteForm, RemoveMemberForm } from '@/components/team-forms';
import { listTeam } from '@/lib/auth';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';
import { WorkspaceSummary } from '@/components/workspace-summary';
import { EmptyState } from '@/components/status-badge';
import { UsersThree } from '@phosphor-icons/react/dist/ssr';

/** The shop's team: the owner invites members and gives each one a role. */
export default async function Team({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const [result, roles] = await Promise.all([
    listTeam(token)
      .then((data) => ({ items: data.items, error: undefined }))
      .catch((error: unknown) => ({ items: undefined, error })),
    listRoles('shop', token).catch(() => null),
  ]);
  // The roles a member can get: the default team role and the owner's custom roles.
  const choices = (roles?.items ?? [])
    .filter((role) => role.kind !== 'FULL' && role.id !== null)
    .map((role) => ({ id: role.id as string, name: roleName('shop', role, locale) }));
  return (
    <Shell locale={locale} currentPath="/team" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Équipe', 'الفريق', 'Team')}</h1>
          <p>
            {lang(
              locale,
              'Chaque membre a un rôle qui fixe ce qu’il voit et modifie. Le rôle par défaut traite les commandes, la livraison, l’aide et les questions clients. Seul vous gérez l’équipe.',
              'لكل عضو دور يحدد ما يعرضه وما يعدّله. الدور الافتراضي يعالج الطلبات والتوصيل والمساعدة وأسئلة الزبائن. أنت وحدك تدير الفريق.',
              'Each member has a role that sets what they see and change. The default role handles orders, delivery, help and customer questions. Only you manage the team.',
            )}
          </p>
        </div>
        <Link className="button secondary" href={href('/team/roles', locale)}>
          {lang(locale, 'Gérer les rôles', 'إدارة الأدوار', 'Manage roles')}
        </Link>
      </div>
      {result.items ? (
        <>
          <WorkspaceSummary
            items={[
              { label: lang(locale, 'Membres', 'الأعضاء', 'Members'), value: result.items.length },
              {
                label: lang(locale, 'Actifs', 'نشطون', 'Active'),
                value: result.items.filter((m) => !m.pending).length,
                tone: 'good',
              },
              {
                label: lang(locale, 'Invitations en attente', 'دعوات معلقة', 'Pending invitations'),
                value: result.items.filter((m) => m.pending).length,
                tone: 'wait',
              },
            ]}
          />
          <div className="workspace-split">
            <section
              className="panel"
              aria-label={lang(locale, 'Membres de la boutique', 'أعضاء المتجر', 'Shop members')}
            >
              <div className="panel-head">
                <h2>{lang(locale, 'Membres de la boutique', 'أعضاء المتجر', 'Shop members')}</h2>
                <span>{result.items.length} / 10</span>
              </div>
              {result.items.length === 0 && (
                <EmptyState
                  icon={UsersThree}
                  title={lang(
                    locale,
                    'Votre équipe commence ici',
                    'ابدأ فريقك من هنا',
                    'Your team starts here',
                  )}
                >
                  {lang(
                    locale,
                    'Invitez un membre pour vous aider à traiter les commandes',
                    'ادع عضوا لمساعدتك في معالجة الطلبات',
                    'Invite a member to help manage orders',
                  )}
                </EmptyState>
              )}
              <ul className="plain-list panel-list">
                {result.items.map((member) => (
                  <li key={member.userId}>
                    <span>
                      <bdi dir="ltr">{member.email}</bdi>
                      <small>
                        {member.role === 'OWNER'
                          ? lang(locale, 'Propriétaire', 'المالك', 'Owner')
                          : (member.roleName ??
                            lang(
                              locale,
                              'Équipe (par défaut)',
                              'الفريق (افتراضي)',
                              'Team (default)',
                            ))}{' '}
                        · {lang(locale, 'depuis le', 'منذ', 'since')}{' '}
                        {orderDate(member.since, locale)}
                        {member.pending
                          ? ` · ${lang(locale, 'invitation en attente', 'دعوة معلّقة', 'invitation pending')}`
                          : ''}
                      </small>
                    </span>
                    {member.role === 'STAFF' && (
                      <span className="member-actions">
                        {choices.length > 1 && member.roleId && (
                          <AssignRoleForm
                            space="shop"
                            userId={member.userId}
                            email={member.email}
                            current={member.roleId}
                            roles={choices}
                            locale={locale}
                          />
                        )}
                        <RemoveMemberForm
                          userId={member.userId}
                          email={member.email}
                          locale={locale}
                        />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel panel--pad workspace-composer" aria-labelledby="invite-title">
              <h2 id="invite-title">
                {lang(locale, 'Inviter un membre', 'دعوة عضو', 'Invite a member')}
              </h2>
              <p>
                {lang(
                  locale,
                  'Il reçoit un e-mail pour choisir son mot de passe, puis active la connexion en deux étapes. 10 membres au plus.',
                  'يتلقى رسالة لاختيار كلمة المرور ثم يفعّل التحقق بخطوتين. 10 أعضاء كحد أقصى.',
                  'They get an email to choose a password, then set up two-step sign-in. At most 10 members.',
                )}
              </p>
              <InviteForm locale={locale} />
            </section>
          </div>
        </>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/team" />
      )}
    </Shell>
  );
}
