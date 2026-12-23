import { Bell } from '@phosphor-icons/react/ssr';
import { openInboxAction } from '@/app/notifications/actions';
import { lang, type Locale } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import type { InboxItem } from '@/lib/orders-api';

const words = (value: InboxItem['title'], locale: Locale) =>
  locale === 'ar' ? value.ar : locale === 'en' ? (value.en ?? value.fr) : value.fr;

/**
 * A message, reminder, price drop or announcement (owner, 2026-12-18), as the order lines: a
 * click opens what it is about and marks it read.
 */
export function InboxRow({ item, locale }: { readonly item: InboxItem; readonly locale: Locale }) {
  const unread = !item.readAt;
  return (
    <form
      action={openInboxAction}
      className={`note-row note-row--${item.kind === 'MESSAGE' ? 'new' : 'progress'}${
        unread ? ' is-unread' : ''
      }`}
    >
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="path" value={item.path ?? ''} />
      <input type="hidden" name="lang" value={locale} />
      {!unread && <input type="hidden" name="read" value="1" />}
      <button type="submit" className="note-row__main">
        <span className="note-row__photo note-row__photo--icon" aria-hidden="true">
          <Bell size={22} />
        </span>
        <span className="note-row__text">
          <span className="note-row__title">{words(item.title, locale)}</span>
          <span className="note-row__summary">{words(item.body, locale)}</span>
        </span>
        <span className="note-row__meta">
          <time dateTime={item.createdAt}>{relativeTime(item.createdAt, locale)}</time>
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
