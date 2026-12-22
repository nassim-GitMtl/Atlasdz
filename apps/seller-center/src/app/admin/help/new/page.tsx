import { UuidSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/shell';
import { TeamTicketForm } from '@/components/team-ticket-form';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';

/** « Écrire à cette boutique »: the team starts a request (the shop gets an email). */
export default async function AdminHelpNew({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const seller = UuidSchema.safeParse(query.seller);
  if (!seller.success) notFound();
  const name = typeof query.name === 'string' ? query.name.slice(0, 120) : '';
  return (
    <Shell locale={locale} currentPath="/admin/help" signedIn>
      <Link className="back-link" href={href(`/admin/sellers/${seller.data}`, locale)}>
        <span aria-hidden="true">←</span>
        {name || lang(locale, 'Boutique', 'المتجر', 'Shop')}
      </Link>
      <div className="page-heading">
        <div>
          <h1>
            {lang(locale, 'Écrire à', 'مراسلة', 'Write to')} {name}
          </h1>
          <p>
            {lang(
              locale,
              'La boutique voit le message dans « Aide Atlas » et reçoit un email.',
              'يرى المتجر الرسالة في «مساعدة أطلس» ويصله بريد إلكتروني.',
              'The shop sees it in « Atlas help » and gets an email.',
            )}
          </p>
        </div>
      </div>
      <TeamTicketForm locale={locale} sellerId={seller.data} />
    </Shell>
  );
}
