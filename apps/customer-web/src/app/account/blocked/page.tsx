import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SiteChrome } from '@/components/site-chrome';
import { UnblockButton } from '@/components/content-menu';
import { customerToken } from '@/lib/cart-api';
import { getHiddenContent } from '@/lib/cart-client';
import { lang, localizedHref, resolveLocale, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';

export const metadata: Metadata = { robots: { index: false } };

const KIND = {
  REVIEW: ['Avis', 'تقييم', 'Review'],
  QUESTION: ['Question', 'سؤال', 'Question'],
  ANSWER: ['Réponse', 'إجابة', 'Answer'],
  SELLER: ['Boutique', 'متجر', 'Shop'],
} as const;
const STATUS = {
  OPEN: ['En cours', 'قيد المراجعة', 'In review', 'wait'],
  KEPT: ['Gardé', 'أُبقي', 'Kept', 'plain'],
  REMOVED: ['Retiré', 'حُذف', 'Removed', 'good'],
} as const;

/** Account › Blocked and hidden: shops, hidden authors (anonymous) and the customer's reports. */
export default async function Blocked({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const token = await customerToken();
  if (!token) redirect(localizedHref('/login', locale));
  const data = await getHiddenContent(token).catch(() => null);
  if (data === null) redirect(localizedHref('/login', locale));
  const nothing = data.sellers.length + data.authors.length + data.reports.length === 0;
  return (
    <SiteChrome locale={locale} pathname="/account/blocked" searchParams={params}>
      <section className="page-container blocked-page">
        <h1>{lang(locale, 'Bloqués et masqués', 'المحظورون والمخفيون', 'Blocked and hidden')}</h1>
        {nothing && (
          <p>
            {lang(
              locale,
              'Rien de bloqué ni de masqué.',
              'لا يوجد شيء محظور أو مخفي.',
              'Nothing blocked or hidden.',
            )}
          </p>
        )}
        {data.sellers.length > 0 && (
          <section aria-labelledby="blocked-shops">
            <h2 id="blocked-shops">
              {lang(locale, 'Boutiques bloquées', 'المتاجر المحظورة', 'Blocked shops')}
            </h2>
            <ul className="blocked-list">
              {data.sellers.map((shop) => (
                <li key={shop.blockId}>
                  <div>
                    <strong>{shop.name}</strong>
                    <small>
                      {lang(locale, 'Depuis le', 'منذ', 'Since')}{' '}
                      {orderDate(shop.createdAt, locale)}
                    </small>
                  </div>
                  <UnblockButton blockId={shop.blockId} locale={locale} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {data.authors.length > 0 && (
          <section aria-labelledby="hidden-people">
            <h2 id="hidden-people">
              {lang(locale, 'Personnes masquées', 'الأشخاص المخفيون', 'Hidden people')}
            </h2>
            <p>
              {lang(
                locale,
                'Les auteurs d’avis et de questions restent anonymes. Vous ne voyez plus ce qu’ils écrivent.',
                'يبقى أصحاب التقييمات والأسئلة مجهولين. لن ترى ما يكتبونه.',
                'Authors of reviews and questions stay anonymous. You no longer see what they write.',
              )}
            </p>
            <ul className="blocked-list">
              {data.authors.map((author) => (
                <li key={author.blockId}>
                  <div>
                    <strong>
                      {author.source === 'REVIEW'
                        ? lang(locale, 'Auteur d’un avis', 'صاحب تقييم', 'Author of a review')
                        : lang(
                            locale,
                            'Auteur d’une question',
                            'صاحب سؤال',
                            'Author of a question',
                          )}
                    </strong>
                    <small>« {author.label} »</small>
                  </div>
                  <UnblockButton blockId={author.blockId} locale={locale} reshow />
                </li>
              ))}
            </ul>
          </section>
        )}
        {data.reports.length > 0 && (
          <section aria-labelledby="my-reports">
            <h2 id="my-reports">{lang(locale, 'Mes signalements', 'بلاغاتي', 'My reports')}</h2>
            <ul className="blocked-list">
              {data.reports.map((report, index) => {
                const [fr, ar, en, tone] = STATUS[report.status];
                const [kfr, kar, ken] = KIND[report.kind];
                return (
                  <li key={`${report.kind}-${report.createdAt}-${index}`}>
                    <span>
                      {lang(locale, kfr, kar, ken)} · {report.label}
                    </span>
                    <span className={`status-chip status-chip--${tone}`}>
                      {lang(locale, fr, ar, en)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </section>
    </SiteChrome>
  );
}
