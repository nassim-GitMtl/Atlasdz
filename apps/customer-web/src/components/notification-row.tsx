import { Bell } from '@phosphor-icons/react/ssr';
import type { OrderNotification } from '@atlas/contracts';
import { openNotificationAction } from '@/app/notifications/actions';
import { lang, type Locale } from '@/lib/i18n';
import {
  firstItem,
  notificationTitle,
  relativeTime,
  summaryLine,
  toneOf,
} from '@/lib/notification-copy';

/**
 * One order update as a useful line (approved 2026-12-10): the product photo, what happened,
 * the shop and amount, how long ago. A click opens the order and marks it read.
 */
export function NotificationRow({
  item,
  locale,
}: {
  readonly item: OrderNotification;
  readonly locale: Locale;
}) {
  const unread = !item.readAt;
  const product = firstItem(item, locale);
  const image = item.detail?.imageUrl;
  return (
    <form
      action={openNotificationAction}
      className={`note-row note-row--${toneOf(item.status)}${unread ? ' is-unread' : ''}`}
    >
      <input type="hidden" name="orderId" value={item.orderId} />
      <input type="hidden" name="sellerOrderId" value={item.sellerOrderId} />
      <input type="hidden" name="version" value={item.version} />
      <input type="hidden" name="lang" value={locale} />
      {!unread && <input type="hidden" name="read" value="1" />}
      <button type="submit" className="note-row__main">
        <span
          className={`note-row__photo${image ? '' : ' note-row__photo--icon'}`}
          aria-hidden="true"
        >
          {image ? (
            <img src={image} alt="" width={48} height={48} loading="lazy" />
          ) : (
            <Bell size={22} />
          )}
        </span>
        <span className="note-row__text">
          <span className="note-row__title">{notificationTitle(item.status, locale)}</span>
          <span className="note-row__summary">{summaryLine(item, locale)}</span>
          {product && <span className="note-row__product">{product}</span>}
        </span>
        <span className="note-row__meta">
          <time dateTime={item.occurredAt}>{relativeTime(item.occurredAt, locale)}</time>
          {unread && (
            <span className="note-row__dot">
              <span className="sr-only">{lang(locale, 'Non lue', 'غير مقروءة', 'Unread')}</span>
            </span>
          )}
        </span>
      </button>
    </form>
  );
}
