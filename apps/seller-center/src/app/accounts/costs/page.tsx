import { Tag } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CostsForm } from '@/components/accounts-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { listOfferCosts } from '@/lib/api';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';

/** « Prix d'achat » (owner, 2026-12-24): what each product costs the shop; never shown to customers. */
export default async function Costs({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await listOfferCosts(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/accounts" signedIn>
      <Link className="back-link" href={href('/accounts', locale)}>
        <span aria-hidden="true">←</span>
        {lang(locale, 'Bilan', 'الحصيلة', 'Accounts')}
      </Link>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Prix d’achat', 'أسعار الشراء', 'Purchase prices')}</h1>
          <p>
            {lang(
              locale,
              'Ce que chaque article vous coûte. Vous seul voyez ces prix, jamais les clients.',
              'كم يكلفك كل منتج. أنت وحدك ترى هذه الأسعار، وليس الزبائن أبدًا.',
              'What each item costs you. Only you see these prices, never customers.',
            )}
          </p>
        </div>
      </div>
      {!result.items ? (
        <ServiceState error={result.error} locale={locale} retryPath="/accounts/costs" />
      ) : result.items.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={Tag}
            title={lang(locale, 'Aucun produit.', 'لا توجد منتجات.', 'No products.')}
          />
        </section>
      ) : (
        <CostsForm items={result.items} locale={locale} />
      )}
    </Shell>
  );
}
