import type { SellerWaitingMessage } from '@atlas/contracts';
import { ChatCircleText } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { href, lang, type Locale } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';

export const waitingHref = (item: SellerWaitingMessage) =>
  item.kind === 'ORDER' ? `/messages/${item.sellerOrderId}` : `/messages/clients/${item.threadId}`;

/** A customer's message still « À répondre », in the bell and on Notifications (2026-12-23). */
export function WaitingMessageRow({
  item,
  locale,
}: {
  readonly item: SellerWaitingMessage;
  readonly locale: Locale;
}) {
  const name = item.name ?? lang(locale, 'un client', 'زبون', 'a customer');
  return (
    <div className="note-row note-row--message is-unread">
      <Link className="note-row__main" href={href(waitingHref(item), locale)}>
        <span className="note-row__icon" aria-hidden="true">
          <ChatCircleText size={20} weight="duotone" />
        </span>
        <span className="note-row__text">
          <span className="note-row__title">
            {lang(locale, `Message de ${name}`, `رسالة من ${name}`, `Message from ${name}`)}{' '}
            {item.sellerOrderId && (
              <bdi className="note-row__ref" dir="ltr">
                #{item.sellerOrderId.slice(0, 8).toUpperCase()}
              </bdi>
            )}
          </span>
          <span className="note-row__summary">{item.body}</span>
        </span>
        <span className="note-row__meta">
          <time dateTime={item.at}>{relativeTime(item.at, locale)}</time>
          <span className="note-row__dot">
            <span className="sr-only">
              {lang(locale, 'À répondre', 'في انتظار ردّك', 'To answer')}
            </span>
          </span>
        </span>
      </Link>
    </div>
  );
}
