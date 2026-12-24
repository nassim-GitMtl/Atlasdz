import { UuidSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CloseMessage } from '@/components/close-message';
import { OrderChat } from '@/components/order-chat';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getOrderSupport, getSellerOrder, getWaitingMessages, readThread } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** One order's conversation with the customer (owner, 2026-12-10); opening it marks it read. */
export default async function Thread({
  params,
  searchParams,
}: {
  readonly params: Promise<{ sellerOrderId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ sellerOrderId }, query] = await Promise.all([params, searchParams]);
  if (!UuidSchema.safeParse(sellerOrderId).success) notFound();
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await Promise.all([
    getSellerOrder(token, sellerOrderId),
    getOrderSupport(token, sellerOrderId),
  ])
    .then(([order, detail]) => ({ order, detail, error: undefined }))
    .catch((error: unknown) => ({ order: undefined, detail: undefined, error }));
  if (result.detail) await readThread(token, result.detail.case.id).catch(() => null);
  const caseId = result.detail?.case.id;
  const last = result.detail?.messages.at(-1);
  // Null when unknown (older API or an outage): no button rather than a wrong one.
  const closed = caseId
    ? await getWaitingMessages(token)
        .then((list) => list.closed?.includes(caseId) ?? null)
        .catch(() => null)
    : null;
  const customer =
    result.order?.deliveryContact?.recipientName ??
    lang(locale, 'le client', 'الزبون', 'the customer');
  return (
    <Shell locale={locale} currentPath="/messages" signedIn>
      <Link className="back-link" href={href('/messages', locale)}>
        <span aria-hidden="true">←</span>
        {lang(locale, 'Messages', 'الرسائل', 'Messages')}
      </Link>
      <div className="page-heading">
        <div>
          <h1>{customer}</h1>
          <p>
            <Link href={href(`/orders/${sellerOrderId}`, locale)}>
              {lang(locale, 'Commande', 'طلب', 'Order')} #{sellerOrderId.slice(0, 8).toUpperCase()}
            </Link>
          </p>
        </div>
      </div>
      {result.error ? (
        <ServiceState
          error={result.error}
          locale={locale}
          retryPath={`/messages/${sellerOrderId}`}
        />
      ) : (
        <>
          <OrderChat
            detail={result.detail ?? null}
            sellerOrderId={sellerOrderId}
            shopName={customer}
            locale={locale}
          />
          {closed === false && caseId && last && (
            <CloseMessage kind="ORDER" threadId={caseId} at={last.createdAt} locale={locale} />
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
      )}
    </Shell>
  );
}
