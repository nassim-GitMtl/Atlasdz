import { ReturnViewSchema, type ReturnView } from '@atlas/contracts';
import { ArrowUUpLeft } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CollectSeveral, ReturnPanel } from '@/components/return-panel';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { listReturns } from '@/lib/api';
import { href, lang, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

const TABS: readonly ReturnView[] = ['RETURNING', 'RECEIVED', 'LOST'];

/** « Retours » (owner, 2026-12-24): parcels coming back to the shop, so that none is lost. */
export default async function Returns({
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
  const result = await listReturns(token, view)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  const totals = result.data?.totals;
  const labels: Record<ReturnView, [string, number | undefined]> = {
    RETURNING: [lang(locale, 'À récupérer', 'للاسترجاع', 'To collect'), totals?.returning],
    LATE: [lang(locale, 'En retard', 'متأخرة', 'Late'), totals?.late],
    RECEIVED: [lang(locale, 'Récupérés', 'مسترجعة', 'Collected'), totals?.received],
    LOST: [lang(locale, 'Perdus', 'مفقودة', 'Lost'), totals?.lost],
  };
  const items = result.data?.items ?? [];
  return (
    <Shell locale={locale} currentPath="/returns" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Retours', 'المرتجعات', 'Returns')}</h1>
          <p>
            {lang(
              locale,
              'Les colis non livrés qui reviennent chez vous : récupérez-les, puis ils reviennent en stock.',
              'الطرود غير المسلّمة العائدة إليك: استرجعها ثم تعود إلى المخزون.',
              'Undelivered parcels coming back to you: collect them and they go back in stock.',
            )}
          </p>
          {totals && totals.fees30dMinor > 0 && (
            <p>
              <strong>
                {lang(
                  locale,
                  'Frais de retour (30 jours)',
                  'مصاريف الإرجاع (30 يومًا)',
                  'Return fees (30 days)',
                )}{' '}
                : {money(totals.fees30dMinor, locale)}
              </strong>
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
              href={href(`/returns?view=${tab}`, locale)}
              className={tab === view ? 'is-selected' : ''}
              aria-current={tab === view ? 'page' : undefined}
            >
              {labels[tab][0]} <span className="chip-count">{labels[tab][1] ?? '—'}</span>
            </Link>
          ))}
        </nav>
      </div>
      {!result.data ? (
        <ServiceState error={result.error} locale={locale} retryPath="/returns" />
      ) : items.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={ArrowUUpLeft}
            title={lang(locale, 'Aucun colis ici.', 'لا توجد طرود هنا.', 'No parcel here.')}
          />
        </section>
      ) : (
        <>
          {view === 'RETURNING' && items.length > 1 && (
            <CollectSeveral
              key={items.map((item) => item.sellerOrderId).join()}
              items={items}
              locale={locale}
            />
          )}
          {items.map((item) => (
            <ReturnPanel
              key={`${item.sellerOrderId}-${item.stage}`}
              value={item}
              locale={locale}
              link
            />
          ))}
        </>
      )}
    </Shell>
  );
}
