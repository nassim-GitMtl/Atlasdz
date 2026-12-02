import {
  ClockCounterClockwise,
  FolderSimple,
  Lifebuoy,
  MagnifyingGlass,
  Package,
  Receipt,
  SignIn,
  Star,
  Storefront,
  Tag,
  UserGear,
  Warning,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EmptyState } from '@/components/status-badge';
import { auditAction, auditArea, auditTone } from '@/lib/audit-labels';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { auditLog } from '@/lib/admin';
import { href, intlLocale, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

const AREAS = [
  'identity',
  'product',
  'offer',
  'seller',
  'seller_order',
  'review',
  'support',
  'catalog',
  'order',
] as const;
const ACTORS = ['staff', 'seller_user', 'customer', 'service'] as const;
const ICONS: Record<string, Icon> = {
  identity: SignIn,
  admin: UserGear,
  staff: UserGear,
  seller: Storefront,
  seller_coupon: Storefront,
  seller_delivery: Storefront,
  offer: Tag,
  product: Package,
  product_submission: Package,
  product_question: Package,
  product_reports: Package,
  seller_order: Receipt,
  order: Receipt,
  review: Star,
  support: Lifebuoy,
  catalog: FolderSimple,
};
const ZONE = 'Africa/Algiers';
const param = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value.trim() : '';

/** Staff accountability: who did what, when, on which record (newest first). */
export default async function AdminAudit({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const filters = {
    area: (AREAS as readonly string[]).includes(param(query.area)) ? param(query.area) : '',
    actor: (ACTORS as readonly string[]).includes(param(query.actor)) ? param(query.actor) : '',
    entity: /^[0-9a-f-]{36}$/.test(param(query.entity)) ? param(query.entity) : '',
  };
  const result = await auditLog(token, {
    ...filters,
    beforeAt: param(query.beforeAt),
    beforeId: param(query.beforeId),
  })
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const actorLabel = (type: string) =>
    ({
      staff: lang(locale, 'Équipe', 'الفريق', 'Staff'),
      seller_user: lang(locale, 'Vendeur', 'بائع', 'Seller'),
      customer: lang(locale, 'Client', 'زبون', 'Customer'),
      service: lang(locale, 'Système', 'النظام', 'System'),
    })[type] ?? type;
  const title = lang(locale, 'Journal d’audit', 'سجل التدقيق', 'Audit log');
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE });
  const time = new Intl.DateTimeFormat(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: ZONE,
  });
  const today = dayKey.format(new Date());
  const yesterday = dayKey.format(new Date(Date.now() - 86_400_000));
  const dayLabel = (day: string) =>
    day === today
      ? lang(locale, 'Aujourd’hui', 'اليوم', 'Today')
      : day === yesterday
        ? lang(locale, 'Hier', 'أمس', 'Yesterday')
        : new Intl.DateTimeFormat(intlLocale(locale), {
            dateStyle: 'full',
            timeZone: 'UTC',
          }).format(new Date(`${day}T12:00:00Z`));
  /** Events grouped by their day in Algiers, newest first (the list is already sorted). */
  const days = <T extends { occurredAt: string }>(items: readonly T[]) => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
      const key = dayKey.format(new Date(item.occurredAt));
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()];
  };
  const filterQuery = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
  return (
    <Shell locale={locale} currentPath="/admin/audit" signedIn>
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>
            {lang(
              locale,
              'Qui a fait quoi, quand et sur quel enregistrement. Le journal ne peut pas être modifié.',
              'من فعل ماذا ومتى وعلى أي سجل. لا يمكن تعديل السجل.',
              'Who did what, when, on which record. The log cannot be changed.',
            )}
          </p>
        </div>
      </div>
      <section className="panel" aria-label={title}>
        <form className="toolbar" action="/admin/audit" method="get" role="search">
          <input type="hidden" name="lang" value={locale} />
          <label className="search-field">
            <MagnifyingGlass aria-hidden="true" size={16} />
            <span className="sr-only">
              {lang(
                locale,
                'Identifiant (enregistrement ou auteur)',
                'المعرّف (سجل أو منفّذ)',
                'Identifier (record or actor)',
              )}
            </span>
            <input
              name="entity"
              dir="ltr"
              maxLength={36}
              defaultValue={filters.entity}
              placeholder={lang(
                locale,
                'Identifiant d’un enregistrement ou d’un auteur',
                'معرّف سجل أو منفّذ',
                'Record or actor identifier',
              )}
            />
          </label>
          <label className="field-inline">
            <span>{lang(locale, 'Domaine', 'المجال', 'Area')}</span>
            <select name="area" defaultValue={filters.area}>
              <option value="">{lang(locale, 'Tous', 'الكل', 'All')}</option>
              {AREAS.map((area) => (
                <option key={area} value={area}>
                  {auditArea(area, locale)}
                </option>
              ))}
            </select>
          </label>
          <label className="field-inline">
            <span>{lang(locale, 'Auteur', 'المنفّذ', 'Actor')}</span>
            <select name="actor" defaultValue={filters.actor}>
              <option value="">{lang(locale, 'Tous', 'الكل', 'All')}</option>
              {ACTORS.map((actor) => (
                <option key={actor} value={actor}>
                  {actorLabel(actor)}
                </option>
              ))}
            </select>
          </label>
          <button className="button small end" type="submit">
            {lang(locale, 'Filtrer', 'تصفية', 'Filter')}
          </button>
        </form>
        {!result.data ? (
          <ServiceState error={result.error} locale={locale} retryPath="/admin/audit" />
        ) : result.data.items.length === 0 ? (
          <div aria-live="polite">
            <EmptyState
              icon={ClockCounterClockwise}
              title={lang(locale, 'Aucun événement.', 'لا توجد أحداث.', 'No events.')}
            />
          </div>
        ) : (
          <div aria-live="polite">
            {days(result.data.items).map(([day, events]) => (
              <section key={day} className="day-group" aria-label={dayLabel(day)}>
                <h2>{dayLabel(day)}</h2>
                <ol className="event-list audit-list">
                  {events.map((event) => {
                    const EventIcon =
                      event.outcome !== 'SUCCEEDED'
                        ? Warning
                        : (ICONS[event.action.split('.')[0] ?? ''] ?? ClockCounterClockwise);
                    return (
                      <li key={event.id}>
                        <span
                          className={`event-icon tone-${auditTone(event.action, event.outcome)}`}
                        >
                          <EventIcon aria-hidden="true" size={18} />
                        </span>
                        <span className="event-body">
                          <span>
                            <strong className="audit-action" title={event.action}>
                              {auditAction(event.action, locale)}
                            </strong>{' '}
                            {event.outcome !== 'SUCCEEDED' && (
                              <span className="badge badge--bad">
                                {lang(locale, 'Refusé', 'مرفوض', 'Refused')}
                              </span>
                            )}
                          </span>
                          <small>
                            {actorLabel(event.actorType)}
                            {event.actorEmail ? ` · ${event.actorEmail}` : ''}
                            {event.entityId ? (
                              <>
                                {' · '}
                                {auditArea(event.entityType, locale)}{' '}
                                <Link
                                  className="mono"
                                  href={`${href('/admin/audit', locale)}&entity=${event.entityId}`}
                                >
                                  {event.entityId.slice(0, 8)}
                                </Link>
                              </>
                            ) : null}
                          </small>
                          {event.reason && <small>{event.reason}</small>}
                          {event.details && (
                            <details>
                              <summary>{lang(locale, 'Détails', 'التفاصيل', 'Details')}</summary>
                              <pre className="audit-details">{event.details}</pre>
                            </details>
                          )}
                        </span>
                        <time className="event-time" dateTime={event.occurredAt}>
                          {time.format(new Date(event.occurredAt))}
                        </time>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
            {result.data.next && (
              <div className="pager" style={{ justifyContent: 'center' }}>
                <Link
                  className="button secondary small"
                  href={`${href('/admin/audit', locale)}&${new URLSearchParams({
                    ...filterQuery,
                    beforeAt: result.data.next.at,
                    beforeId: result.data.next.id,
                  }).toString()}`}
                >
                  {lang(locale, 'Événements plus anciens', 'أحداث أقدم', 'Older events')}
                </Link>
              </div>
            )}
          </div>
        )}
      </section>
    </Shell>
  );
}
