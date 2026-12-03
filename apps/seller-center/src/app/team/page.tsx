import { redirect } from 'next/navigation';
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

/** The shop's team: the owner invites members who handle orders, delivery and support. */
export default async function Team({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await listTeam(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/team" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Équipe', 'الفريق', 'Team')}</h1>
          <p>
            {lang(
              locale,
              'Les membres traitent les commandes, la livraison, les demandes d’aide et les questions clients. Ils ne peuvent modifier ni les offres, ni les produits, ni les tarifs de livraison, ni les informations légales, ni l’équipe.',
              'يعالج الأعضاء الطلبات والتوصيل وطلبات المساعدة وأسئلة الزبائن، ولا يمكنهم تعديل العروض أو المنتجات أو أسعار التوصيل أو المعلومات القانونية أو الفريق.',
              'Members handle orders, delivery, help requests and customer questions. They cannot change offers, products, delivery prices, legal information or the team.',
            )}
          </p>
        </div>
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
                          : lang(locale, 'Membre', 'عضو', 'Member')}{' '}
                        · {lang(locale, 'depuis le', 'منذ', 'since')}{' '}
                        {orderDate(member.since, locale)}
                        {member.pending
                          ? ` · ${lang(locale, 'invitation en attente', 'دعوة معلّقة', 'invitation pending')}`
                          : ''}
                      </small>
                    </span>
                    {member.role === 'STAFF' && (
                      <RemoveMemberForm
                        userId={member.userId}
                        email={member.email}
                        locale={locale}
                      />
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
