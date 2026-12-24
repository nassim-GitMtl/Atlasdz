import { ReturnViewSchema, type ReturnView } from '@atlas/contracts';
import { ArrowUUpLeft } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ReturnSummary } from '@/components/return-panel';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getAdminReturns } from '@/lib/admin';
import { href, lang, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

const TABS: readonly ReturnView[] = ['LATE', 'RETURNING', 'RECEIVED', 'LOST'];

/** Every shop's undelivered parcels (owner, 2026-12-24): which ones take too long. Read-only. */
export default async function AdminReturns({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const asked = ReturnViewSchema.safeParse(params.view);
  const view = asked.success ? asked.data : 'RETURNING';
  const result = await getAdminReturns(token, view)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const totals = result.data?.totals;
  const labels: Record<ReturnView, [string, number | undefined]> = {
    LATE: [lang(locale, 'En retard (+10 j)', 'متأخرة (+10 أيام)', 'Late (+10 d)'), totals?.late],
    RETURNING: [lang(locale, 'En route', 'في الطريق', 'On the way'), totals?.returning],
    RECEIVED: [lang(locale, 'Récupérés', 'مسترجعة', 'Collected'), totals?.received],
    LOST: [lang(locale, 'Perdus', 'مفقودة', 'Lost'), totals?.lost],
  };
  const items = result.data?.items ?? [];
  return (
    <Shell locale={locale} currentPath="/admin/returns" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Retours', 'المرتجعات', 'Returns')}</h1>
          <p>
            {lang(
              locale,
              'Les colis non livrés de toutes les boutiques, jusqu’à leur retour en stock.',
              'الطرود غير المسلّمة لكل المتاجر حتى عودتها إلى المخزون.',
              'Every shop’s undelivered parcels, until they are back in stock.',
            )}
          </p>
          {totals && (
            <p>
              {lang(
                locale,
                'Frais de retour payés par les boutiques (30 jours)',
                'مصاريف الإرجاع التي دفعتها المتاجر (30 يومًا)',
                'Return fees paid by shops (30 days)',
              )}{' '}
              : <strong>{money(totals.fees30dMinor, locale)}</strong>
            </p>
          )}
        </div>
      </div>
      <div className="order-filters">
        <nav
          className="category-chips"
          aria-label={lang(locale, 'Retours', 'المرتجعات', 'Returns')}
        >
          {TABS.map((tab) => (
            <Link
              key={tab}
              href={href(`/admin/returns?view=${tab}`, locale)}
              className={tab === view ? 'is-selected' : ''}
              aria-current={tab === view ? 'page' : undefined}
            >
              {labels[tab][0]} <span className="chip-count">{labels[tab][1] ?? '—'}</span>
            </Link>
          ))}
        </nav>
      </div>
      {!result.data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/returns" />
      ) : items.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={ArrowUUpLeft}
            title={lang(locale, 'Aucun colis ici.', 'لا توجد طرود هنا.', 'No parcel here.')}
          />
        </section>
      ) : (
        items.map((item) => (
          <section className="panel panel--pad return-panel" key={item.sellerOrderId}>
            <h2>
              <Link href={href(`/admin/sellers/${item.seller.id}`, locale)}>
                {item.seller.name}
              </Link>{' '}
              ·{' '}
              <Link href={href(`/admin/orders/${item.sellerOrderId}`, locale)}>
                #{item.sellerOrderId.slice(0, 8).toUpperCase()}
              </Link>
            </h2>
            <ReturnSummary value={item} locale={locale} />
          </section>
        ))
      )}
    </Shell>
  );
}
