import { UuidSchema } from '@atlas/contracts';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ContactChat } from '@/components/contact-chat';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken } from '@/lib/cart-api';
import { ContactApiError, getContact } from '@/lib/contact-api';
import { lang, localizedHref, type SearchParams, resolveLocale } from '@/lib/i18n';

/** One « Contactez-nous » conversation with the Atlas team; opening it marks it read. */
export default async function ContactThread({
  params,
  searchParams,
}: {
  readonly params: Promise<{ ticketId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const [{ ticketId }, query] = await Promise.all([params, searchParams]);
  if (!UuidSchema.safeParse(ticketId).success) notFound();
  const locale = resolveLocale(query.lang);
  const token = await customerToken();
  if (!token) redirect(localizedHref('/login', locale, { next: `/contact/${ticketId}` }));
  const result = await getContact(token, ticketId)
    .then((ticket) => ({ ticket, error: undefined }))
    .catch((error: unknown) => ({ ticket: undefined, error }));
  if (result.error instanceof ContactApiError && result.error.reason === 'missing') notFound();
  // An expired session signs in again, then comes back here.
  if (result.error instanceof ContactApiError && result.error.reason === 'auth')
    redirect(localizedHref('/login', locale, { next: `/contact/${ticketId}` }));
  return (
    <SiteChrome locale={locale} pathname="/contact" searchParams={query}>
      <section className="page-container contact-page">
        <Link href={localizedHref('/contact', locale)}>
          ← {lang(locale, 'Contactez-nous', 'اتصل بنا', 'Contact us')}
        </Link>
        <h1>{lang(locale, 'Équipe Atlas DZ', 'فريق أطلس', 'Atlas DZ team')}</h1>
        {result.ticket ? (
          <>
            <p className="contact-note">{result.ticket.subject}</p>
            <ContactChat ticket={result.ticket} locale={locale} />
          </>
        ) : (
          <p role="alert" className="form-error">
            {lang(
              locale,
              'Conversation indisponible pour le moment. Réessayez.',
              'المحادثة غير متاحة حاليًا. أعد المحاولة.',
              'Conversation unavailable right now. Try again.',
            )}
          </p>
        )}
      </section>
    </SiteChrome>
  );
}
