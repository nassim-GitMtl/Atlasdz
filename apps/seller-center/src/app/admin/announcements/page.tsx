import { redirect } from 'next/navigation';
import { AnnouncementForm } from '@/components/announcement-form';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getAnnouncements } from '@/lib/admin';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import { accessToken } from '@/lib/session';

/**
 * Admin › Annonces (owner, 2026-12-18): a message from Atlas DZ to every client, shown in the
 * app's and website's notifications and sent to their phones.
 */
export default async function AdminAnnouncements({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getAnnouncements(token)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const words = (value: { fr: string; ar: string; en: string }) =>
    locale === 'ar' ? value.ar : locale === 'en' ? value.en : value.fr;
  return (
    <Shell locale={locale} currentPath="/admin/announcements" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Annonces', 'الإعلانات', 'Announcements')}</h1>
          <p>
            {lang(
              locale,
              'Un message d’Atlas DZ à tous les clients : dans les notifications de l’application et du site, et sur leur téléphone.',
              'رسالة من Atlas DZ إلى كل الزبائن: في إشعارات التطبيق والموقع وعلى هواتفهم.',
              'A message from Atlas DZ to every client: in the app and website notifications, and on their phones.',
            )}
          </p>
        </div>
      </div>
      <section className="panel panel--pad">
        <AnnouncementForm locale={locale} />
      </section>
      {!result.data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/announcements" />
      ) : (
        <section className="panel">
          {result.data.items.length === 0 ? (
            <p className="panel--pad muted">
              {lang(
                locale,
                'Aucune annonce pour l’instant.',
                'لا إعلانات بعد.',
                'No announcements yet.',
              )}
            </p>
          ) : (
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label={lang(locale, 'Annonces', 'الإعلانات', 'Announcements')}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{lang(locale, 'Quand', 'متى', 'When')}</th>
                    <th scope="col">{lang(locale, 'Annonce', 'الإعلان', 'Announcement')}</th>
                    <th scope="col">{lang(locale, 'Clients', 'الزبائن', 'Clients')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <time dateTime={item.createdAt}>
                          {relativeTime(item.createdAt, locale)}
                        </time>
                      </td>
                      <td>
                        <strong>{words(item.title)}</strong>
                        <br />
                        {words(item.body)}
                        {item.path ? <span className="muted"> · {item.path}</span> : null}
                      </td>
                      <td>
                        {item.recipients}
                        {item.audience === 'DEALS' ? (
                          <span className="muted">
                            {' '}
                            · {lang(locale, 'Bons plans', 'العروض', 'Deals')}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </Shell>
  );
}
