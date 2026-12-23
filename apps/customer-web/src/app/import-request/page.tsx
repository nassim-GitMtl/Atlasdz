import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteChrome } from '@/components/site-chrome';
import { getAccount } from '@/lib/account-api';
import { customerToken } from '@/lib/cart-api';
import { getImportShop } from '@/lib/catalog-api';
import { resolveLocale, type SearchParams } from '@/lib/i18n';
import { ImportQuestionnaire, type ImportAccount } from './import-questionnaire';

export const metadata: Metadata = { title: 'Demande d’importation', robots: { index: false } };

/**
 * « Demande d'importation » (owner, 2026-12-23, canvas MyLWzqzJw6Xp7tYZ67z2hH): five short
 * questions, a summary, then the request goes to the import shop's messages. `q` is what was
 * searched.
 */
export default async function ImportRequestPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const shop = await getImportShop();
  if (!shop) notFound();
  const token = await customerToken();
  const profile = token ? await getAccount(token).catch(() => null) : null;
  // The price comes back in Messages: a guest order's account is finished first, as for
  // « Contactez-nous ».
  const account: ImportAccount =
    profile === null ? 'signedOut' : profile.guest === true ? 'guest' : 'ready';
  return (
    <SiteChrome locale={locale} pathname="/import-request" searchParams={params}>
      <section className="page-container import-page">
        <ImportQuestionnaire
          locale={locale}
          shopName={shop.name}
          account={account}
          query={typeof params.q === 'string' ? params.q : undefined}
        />
      </section>
    </SiteChrome>
  );
}
