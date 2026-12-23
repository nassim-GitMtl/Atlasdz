import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteChrome } from '@/components/site-chrome';
import { getAccount } from '@/lib/account-api';
import { customerToken } from '@/lib/cart-api';
import { getImportShop } from '@/lib/catalog-api';
import { splitName } from '@/lib/contact-name';
import { resolveLocale, type SearchParams } from '@/lib/i18n';
import { importPhone, type ImportContact } from '@/lib/import-request';
import { listAddresses, listOrders } from '@/lib/orders-api';
import { ImportQuestionnaire, type ImportAccount } from './import-questionnaire';

export const metadata: Metadata = { title: 'Demande d’importation', robots: { index: false } };

/** The name and phone of the client's last delivery (saved address, else last order). */
async function lastContact(token: string, signInPhone?: string | null): Promise<ImportContact> {
  const saved = (await listAddresses(token).catch(() => null))?.items[0];
  const recent = saved
    ? undefined
    : (await listOrders(token, 1).catch(() => null))?.items[0]?.quote.deliveryContact;
  const { first, last } = splitName(saved?.recipientName ?? recent?.recipientName ?? '');
  const phone = saved?.phone ?? recent?.phone ?? signInPhone ?? '';
  return { firstName: first, lastName: last, phone: importPhone(phone) ?? '' };
}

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
  const contact = token && profile ? await lastContact(token, profile.signInPhone) : null;
  return (
    <SiteChrome locale={locale} pathname="/import-request" searchParams={params}>
      <section className="page-container import-page">
        <ImportQuestionnaire
          locale={locale}
          shopName={shop.name}
          account={account}
          query={typeof params.q === 'string' ? params.q : undefined}
          contact={contact}
        />
      </section>
    </SiteChrome>
  );
}
