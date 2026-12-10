import type { OrderNotification } from '@atlas/contracts';
import {
  CheckCircle,
  ShoppingBagOpen,
  Truck,
  XCircle,
  ArrowsClockwise,
} from '@phosphor-icons/react/dist/ssr';
import { openNotificationAction } from '@/app/notifications/actions';
import { lang, type Locale } from '@/lib/i18n';
import {
  firstItem,
  kindOf,
  notificationTitle,
  relativeTime,
  summaryLine,
} from '@/lib/notification-copy';

const ICONS = {
  NEW: ShoppingBagOpen,
  CANCELLED: XCircle,
  DELIVERY: Truck,
  PROGRESS: ArrowsClockwise,
} as const;

/**
 * One notification as a useful line (approved 2026-12-10): what happened, the order's items,
 * amount and commune, how long ago. A click opens the order and marks it read.
 */
export function NotificationRow({
  item,
  locale,
  compact = false,
}: {
  readonly item: OrderNotification;
  readonly locale: Locale;
  readonly compact?: boolean;
}) {
  const kind = kindOf(item.status);
  const Icon = item.status === 'DELIVERED' ? CheckCircle : ICONS[kind];
  const unread = !item.readAt;
  const summary = summaryLine(item, locale);
  const product = compact ? null : firstItem(item, locale);
  return (
    <form
      action={openNotificationAction}
      className={`note-row note-row--${kind.toLowerCase()}${unread ? ' is-unread' : ''}`}
    >
      <input type="hidden" name="sellerOrderId" value={item.sellerOrderId} />
      <input type="hidden" name="version" value={item.version} />
      <input type="hidden" name="lang" value={locale} />
      {!unread && <input type="hidden" name="read" value="1" />}
      <button type="submit" className="note-row__main">
        <span className="note-row__icon" aria-hidden="true">
          <Icon size={20} weight="duotone" />
        </span>
        <span className="note-row__text">
          <span className="note-row__title">
            {notificationTitle(item.status, locale)}{' '}
            <bdi className="note-row__ref" dir="ltr">
              #{item.sellerOrderId.slice(0, 8).toUpperCase()}
            </bdi>
          </span>
          {summary && <span className="note-row__summary">{summary}</span>}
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
