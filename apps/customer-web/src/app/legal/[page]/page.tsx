import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/page-meta';
import { notFound } from 'next/navigation';
import { SiteChrome } from '@/components/site-chrome';
import { LEGAL_PAGES, legalContent, legalFacts, type LegalPage } from '@/lib/legal-content';
import type { SearchParams } from '@/lib/i18n';
import { resolveLocale, lang } from '@/lib/i18n';

export async function generateMetadata({
  params,
  searchParams,
}: {
  readonly params: Promise<{ page: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const { page } = await params;
  if (!(LEGAL_PAGES as readonly string[]).includes(page)) return {};
  const locale = await localeOf(searchParams);
  const content = legalContent(page as LegalPage, locale, legalFacts(process.env, locale));
  return { ...pageMetadata(`/legal/${page}`, locale, null), title: content.title };
}

export default async function Legal({
  params,
  searchParams,
}: {
  readonly params: Promise<{ page: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { page } = await params;
  if (!(LEGAL_PAGES as readonly string[]).includes(page)) notFound();
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const facts = legalFacts(process.env, locale);
  const content = legalContent(page as LegalPage, locale, facts);
  return (
    <SiteChrome locale={locale} pathname={`/legal/${page}`} searchParams={query}>
      <article className="page-container auth-page legal-page">
        {!facts.reviewed && (
          <p role="note" className="cart-feedback">
            {lang(
              locale,
              'Modèle à faire valider par un juriste avant le lancement.',
              'نموذج يجب أن يراجعه محامٍ قبل الإطلاق.',
              'Template to be reviewed by a lawyer before launch.',
            )}
          </p>
        )}
        <h1>{content.title}</h1>
        {locale === 'en' && (
          <p className="cart-notice" lang="en">
            Our legal documents are published in French and Arabic. The French version below is the
            binding text.
          </p>
        )}
        {content.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </section>
        ))}
      </article>
    </SiteChrome>
  );
}
