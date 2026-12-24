import { UuidSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CloseMessage } from '@/components/close-message';
import { Shell } from '@/components/shell';
import { ShopChat } from '@/components/shop-chat';
import { ServiceState } from '@/components/states';
import { getShopChat, getWaitingMessages } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** A client who wrote before ordering (owner, 2026-12-18); opening it marks it read. */
export default async function ClientThread({
  params,
  searchParams,
}: {
  readonly params: Promise<{ threadId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ threadId }, query] = await Promise.all([params, searchParams]);
  if (!UuidSchema.safeParse(threadId).success) notFound();
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getShopChat(token, threadId)
    .then((thread) => ({ thread, error: undefined }))
    .catch((error: unknown) => ({ thread: undefined, error }));
  const product = result.thread?.product;
  const last = result.thread?.messages.at(-1);
  // Null when unknown (older API or an outage): no button rather than a wrong one.
  const closed = await getWaitingMessages(token)
    .then((list) => list.closed?.includes(threadId) ?? null)
    .catch(() => null);
  return (
    <Shell locale={locale} currentPath="/messages" signedIn>
      <Link className="back-link" href={href('/messages', locale)}>
        <span aria-hidden="true">←</span>
        {lang(locale, 'Messages', 'الرسائل', 'Messages')}
      </Link>
      <div className="page-heading">
        <div>
          <h1>{result.thread?.client ?? lang(locale, 'Client', 'زبون', 'Client')}</h1>
          <p>
            {lang(locale, 'Question avant commande', 'سؤال قبل الطلب', 'Question before ordering')}
            {product?.title ? ` · ${locale === 'ar' ? product.title.ar : product.title.fr}` : ''}
          </p>
        </div>
      </div>
      {result.thread ? (
        <>
          <ShopChat thread={result.thread} locale={locale} />
          {closed === false && last && (
            <CloseMessage kind="SHOP" threadId={threadId} at={last.createdAt} locale={locale} />
          )}
          {closed && (
            <p className="notice" role="status">
              {lang(
                locale,
                'Conversation fermée. Un nouveau message la rouvre.',
                'المحادثة مغلقة. رسالة جديدة تعيد فتحها.',
                'Conversation closed. A new message opens it again.',
              )}
            </p>
          )}
        </>
      ) : (
        <ServiceState
          error={result.error}
          locale={locale}
          retryPath={`/messages/clients/${threadId}`}
        />
      )}
    </Shell>
  );
}
