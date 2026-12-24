import { redirect } from 'next/navigation';
import { CloseMessage } from '@/components/close-message';
import { AnswerForm } from '@/components/question-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listSellerQuestions } from '@/lib/api';
import { href, lang, localeFrom, localized, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';
import { WorkspaceSummary } from '@/components/workspace-summary';
import { EmptyState } from '@/components/status-badge';
import { ChatCircleText } from '@phosphor-icons/react/dist/ssr';

/** Customers' questions on the seller's products; answers are public on the product page. */
export default async function Questions({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await listSellerQuestions(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/questions" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Questions clients', 'أسئلة الزبائن', 'Customer questions')}</h1>
          <p>
            {lang(
              locale,
              'Questions posées avant achat sur vos produits. Votre réponse est publique sur la fiche.',
              'أسئلة قبل الشراء حول منتجاتك. ردّك يظهر للجميع على صفحة المنتج.',
              'Questions asked before buying your products. Your answer is public on the product page.',
            )}
          </p>
        </div>
      </div>
      {result.items && (
        <WorkspaceSummary
          items={[
            {
              label: lang(locale, 'Questions reçues', 'الأسئلة المستلمة', 'Questions received'),
              value: result.items.length,
            },
            {
              label: lang(locale, 'À répondre', 'بانتظار الرد', 'Awaiting reply'),
              value: result.items.filter((q) => q.answer === null && !q.closed).length,
              tone: 'wait',
            },
            {
              label: lang(locale, 'Répondues', 'تم الرد', 'Answered'),
              value: result.items.filter((q) => q.answer !== null).length,
              tone: 'good',
            },
          ]}
        />
      )}
      {result.items ? (
        result.items.length === 0 ? (
          <section className="panel">
            <EmptyState
              icon={ChatCircleText}
              title={lang(
                locale,
                'Aucune question pour l’instant',
                'لا توجد أسئلة حتى الآن',
                'No questions yet',
              )}
            />
          </section>
        ) : (
          <div className="question-list">
            {result.items.map((question) => (
              <article className="question-card" key={question.id}>
                <span
                  className={`badge badge--${question.answer === null && !question.closed ? 'wait' : 'good'}`}
                >
                  {question.answer === null
                    ? question.closed
                      ? lang(locale, 'Fermée', 'مغلقة', 'Closed')
                      : lang(locale, 'À répondre', 'بانتظار الرد', 'Awaiting reply')
                    : lang(locale, 'Répondu', 'تم الرد', 'Answered')}
                </span>
                <h2>{localized(question.product.title, locale)}</h2>
                <p className="question-body">{question.body}</p>
                <small>
                  {orderDate(question.createdAt, locale)}
                  {question.answer === null &&
                    ` · ${lang(locale, 'Sans réponse', 'دون رد', 'Unanswered')}`}
                </small>
                <AnswerForm questionId={question.id} current={question.answer} locale={locale} />
                {question.answer === null && !question.closed && (
                  <CloseMessage
                    kind="QUESTION"
                    threadId={question.id}
                    at={question.createdAt}
                    locale={locale}
                  />
                )}
              </article>
            ))}
          </div>
        )
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/questions" />
      )}
    </Shell>
  );
}
