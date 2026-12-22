import type { StaffInboxItem } from '@atlas/contracts';
import {
  ChatCenteredText,
  ChatsCircle,
  Crown,
  Flag,
  IdentificationCard,
  Lifebuoy,
  Package,
  ShieldCheck,
  Storefront,
  Timer,
} from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { href, type Locale } from '@/lib/i18n';
import { relativeTime } from '@/lib/notification-copy';
import { inboxLine, inboxPath, inboxTitle } from '@/lib/staff-inbox-copy';

const ICONS = {
  SELLER: Storefront,
  PROFILE: IdentificationCard,
  PRODUCT: Package,
  OFFER: ShieldCheck,
  PLAN: Crown,
  REPORT: Flag,
  CONTENT: ChatCenteredText,
  ESCALATION: Lifebuoy,
  LATE_ORDER: Timer,
  SHOP_TICKET: ChatsCircle,
} as const;
const TONE = {
  SELLER: 'new',
  PROFILE: 'new',
  PRODUCT: 'new',
  OFFER: 'new',
  PLAN: 'new',
  REPORT: 'cancelled',
  CONTENT: 'cancelled',
  ESCALATION: 'cancelled',
  LATE_ORDER: 'progress',
  SHOP_TICKET: 'new',
} as const;

/** One waiting item of the team's feed (approved 2026-12-10); a click opens where it's handled. */
export function StaffInboxRow({
  item,
  locale,
}: {
  readonly item: StaffInboxItem;
  readonly locale: Locale;
}) {
  const Icon = ICONS[item.type];
  const line = inboxLine(item, locale);
  return (
    <div className={`note-row note-row--${TONE[item.type]}`}>
      <Link className="note-row__main" href={href(inboxPath(item), locale)}>
        <span className="note-row__icon" aria-hidden="true">
          <Icon size={20} weight="duotone" />
        </span>
        <span className="note-row__text">
          <span className="note-row__title">{inboxTitle(item, locale)}</span>
          {line && <span className="note-row__summary">{line}</span>}
        </span>
        <span className="note-row__meta">
          <time dateTime={item.at}>{relativeTime(item.at, locale)}</time>
        </span>
      </Link>
    </div>
  );
}
