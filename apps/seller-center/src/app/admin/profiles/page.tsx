import type { AdminProfileChange } from '@atlas/contracts';
import { IdentificationCard } from '@phosphor-icons/react/dist/ssr';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ProfileDecision } from '@/components/profile-decision';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getProfileChanges } from '@/lib/admin';
import { href, lang, localeFrom, type Locale, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

type Version = AdminProfileChange['current'];

function Column({
  title,
  version,
  other,
  locale,
}: {
  readonly title: string;
  readonly version: Version;
  /** The other version: what differs is marked. */
  readonly other: Version;
  readonly locale: Locale;
}) {
  const changed = (a: unknown, b: unknown) =>
    JSON.stringify(a) !== JSON.stringify(b) ? ' is-changed' : '';
  return (
    <div className="profile-version">
      <h3>{title}</h3>
      <div className={`profile-version__logo${changed(version.logoUrl, other.logoUrl)}`}>
        {version.logoUrl ? (
          <img loading="lazy" src={version.logoUrl} alt="" width={72} height={72} />
        ) : (
          <span>{lang(locale, 'Aucun logo', 'لا يوجد شعار', 'No logo')}</span>
        )}
      </div>
      <dl>
        <dt>{lang(locale, 'Nom', 'الاسم', 'Name')}</dt>
        <dd className={changed(version.name, other.name)}>{version.name}</dd>
        <dt>FR</dt>
        <dd className={changed(version.description.fr, other.description.fr)} lang="fr">
          {version.description.fr}
        </dd>
        <dt>AR</dt>
        <dd className={changed(version.description.ar, other.description.ar)} lang="ar" dir="rtl">
          {version.description.ar}
        </dd>
        <dt>EN</dt>
        <dd
          className={changed(version.description.en ?? null, other.description.en ?? null)}
          lang="en"
        >
          {version.description.en ?? '—'}
        </dd>
      </dl>
    </div>
  );
}

/** À valider › Profils: shops' name, description and logo changes, old and new side by side. */
export default async function ProfileChanges({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getProfileChanges(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/admin/profiles" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Profils à valider', 'ملفات للمراجعة', 'Profiles to approve')}</h1>
          <p>
            {lang(
              locale,
              'Nom, descriptions et logo proposés par les boutiques. Rien n’est publié avant votre validation ; ce qui change est surligné.',
              'الاسم والأوصاف والشعار التي اقترحتها المتاجر. لا يُنشر شيء قبل موافقتك؛ ما تغيّر مُميَّز.',
              'Names, descriptions and logos proposed by shops. Nothing is published before you approve; what changed is highlighted.',
            )}
          </p>
        </div>
      </div>
      {!result.items ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/profiles" />
      ) : result.items.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={IdentificationCard}
            title={lang(locale, 'Rien à valider.', 'لا شيء للمراجعة.', 'Nothing to approve.')}
          />
        </section>
      ) : (
        result.items.map((item) => (
          <section className="panel panel--pad profile-change" key={item.id}>
            <div className="panel-head">
              <h2>{item.current.name}</h2>
              <small>
                {lang(locale, 'Envoyé le', 'أُرسل في', 'Sent on')}{' '}
                {orderDate(item.submittedAt, locale)}
              </small>
            </div>
            <div className="profile-compare">
              <Column
                title={lang(locale, 'Actuel (visible)', 'الحالي (ظاهر)', 'Current (shown)')}
                version={item.current}
                other={item.proposed}
                locale={locale}
              />
              <Column
                title={lang(locale, 'Proposé', 'المقترح', 'Proposed')}
                version={item.proposed}
                other={item.current}
                locale={locale}
              />
            </div>
            <ProfileDecision id={item.id} locale={locale} />
          </section>
        ))
      )}
    </Shell>
  );
}
