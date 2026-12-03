import { Star } from '@phosphor-icons/react/dist/ssr';
import { redirect } from 'next/navigation';
import { ReviewModerationForm } from '@/components/admin-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getReviews } from '@/lib/admin';
import { adminCopy } from '@/lib/admin-copy';
import { href, intlLocale, localeFrom, localized, lang, type SearchParams } from '@/lib/i18n';
import { WorkspaceSummary } from '@/components/workspace-summary';
import { accessToken } from '@/lib/session';

/** Customer reviews, newest first: staff hide or republish one, with a reason. */
export default async function AdminReviews({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const t = adminCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getReviews(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const day = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' });
  return (
    <Shell locale={locale} currentPath="/admin/reviews" signedIn>
      <div className="page-heading">
        <div>
          <h1>{t.reviews}</h1>
          <p>{t.reviewsBody}</p>
        </div>
      </div>
      {result.items && (
        <WorkspaceSummary
          items={[
            {
              label: lang(locale, 'Avis récents', 'التقييمات الأخيرة', 'Recent reviews'),
              value: result.items.length,
            },
            {
              label: t.reviewPublished,
              value: result.items.filter((r) => r.status !== 'HIDDEN').length,
              tone: 'good',
            },
            {
              label: t.reviewHidden,
              value: result.items.filter((r) => r.status === 'HIDDEN').length,
            },
          ]}
        />
      )}
      {!result.items ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/reviews" />
      ) : result.items.length === 0 ? (
        <section className="panel">
          <div className="empty-state">
            <Star aria-hidden="true" size={32} />
            <strong>{t.reviewsEmpty}</strong>
          </div>
        </section>
      ) : (
        <section className="panel" aria-label={t.reviews}>
          <ul className="event-list">
            {result.items.map((review) => (
              <li key={review.id}>
                <span
                  className={`event-icon ${review.status === 'HIDDEN' ? 'tone-bad' : 'tone-info'}`}
                >
                  <Star aria-hidden="true" size={18} weight="fill" />
                </span>
                <div className="event-body">
                  <span>
                    <span role="img" aria-label={`${review.rating}/5`}>
                      {'★'.repeat(review.rating) + '☆'.repeat(5 - review.rating)}
                    </span>{' '}
                    <span className={`badge badge--${review.status === 'HIDDEN' ? 'bad' : 'good'}`}>
                      {review.status === 'HIDDEN' ? t.reviewHidden : t.reviewPublished}
                    </span>
                  </span>
                  <strong>{localized(review.productTitle, locale)}</strong>
                  <small>
                    {review.sellerName} · {day.format(new Date(review.createdAt))}
                  </small>
                  {review.body && <blockquote>{review.body}</blockquote>}
                  {review.reply && (
                    <small>
                      <strong>{t.reviewReply} :</strong> {review.reply}
                    </small>
                  )}
                  {review.moderationReason && (
                    <small>
                      <strong>{t.reviewHiddenBecause} :</strong> {review.moderationReason}
                    </small>
                  )}
                  <ReviewModerationForm review={review} locale={locale} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
