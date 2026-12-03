import { ChatCircleText } from '@phosphor-icons/react/dist/ssr';
import { redirect } from 'next/navigation';
import { EmptyState, StatusBadge } from '@/components/status-badge';
import { HideQuestionForm } from '@/components/question-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listStaffQuestions } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';
import { WorkspaceSummary } from '@/components/workspace-summary';

/** Staff moderation of customer questions (latest 50). */
export default async function AdminQuestions({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await listStaffQuestions(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/admin/questions" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Questions clients', 'أسئلة الزبائن', 'Customer questions')}</h1>
          <p>
            {lang(
              locale,
              'Masquez une question hors sujet ou contenant des données personnelles.',
              'أخفِ أي سؤال خارج الموضوع أو يحتوي على بيانات شخصية.',
              'Hide a question that is off-topic or contains personal data.',
            )}
          </p>
        </div>
      </div>
      {result.items && (
        <WorkspaceSummary
          items={[
            {
              label: lang(locale, 'Questions récentes', 'الأسئلة الأخيرة', 'Recent questions'),
              value: result.items.length,
            },
            {
              label: lang(locale, 'Publiées', 'منشورة', 'Published'),
              value: result.items.filter((q) => q.status === 'PUBLISHED').length,
              tone: 'good',
            },
            {
              label: lang(locale, 'Masquées', 'مخفية', 'Hidden'),
              value: result.items.filter((q) => q.status !== 'PUBLISHED').length,
            },
          ]}
        />
      )}
      {result.items && result.items.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={ChatCircleText}
            title={lang(locale, 'Aucune question.', 'لا توجد أسئلة.', 'No questions.')}
          />
        </section>
      ) : result.items ? (
        <section className="panel">
          <ul className="event-list">
            {result.items.map((question) => (
              <li key={question.id}>
                <span
                  className={`event-icon ${question.status === 'PUBLISHED' ? 'tone-info' : ''}`}
                >
                  <ChatCircleText aria-hidden="true" size={18} />
                </span>
                <span className="event-body">
                  <span>{question.body}</span>
                  <small>
                    {orderDate(question.createdAt, locale)} · {question.productSlug}
                  </small>
                </span>
                <StatusBadge code={question.status} locale={locale} />
                {question.status === 'PUBLISHED' && (
                  <HideQuestionForm questionId={question.id} locale={locale} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/questions" />
      )}
    </Shell>
  );
}
