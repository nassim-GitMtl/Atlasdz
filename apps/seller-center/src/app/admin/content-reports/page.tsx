import { ChatCenteredText } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { DecideContentForm } from '@/components/report-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { EmptyState } from '@/components/status-badge';
import { getContentReports } from '@/lib/admin';
import { href, lang, localeFrom, type Locale, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const KIND = {
  REVIEW: ['Avis', 'تقييم', 'Review'],
  QUESTION: ['Question', 'سؤال', 'Question'],
  ANSWER: ['Réponse de vendeur', 'إجابة بائع', 'Seller answer'],
  SELLER: ['Boutique', 'متجر', 'Shop'],
} as const;
const REASON = {
  OFFENSIVE: ['Insultant ou haineux', 'مسيء أو يحض على الكراهية', 'Insulting or hateful'],
  FAKE: ['Faux avis ou publicité', 'تقييم مزيف أو إعلان', 'Fake or advertising'],
  PRIVATE_INFO: ['Info privée', 'معلومة خاصة', 'Private info'],
  SCAM: ['Arnaque', 'احتيال', 'Scam'],
  OTHER: ['Autre', 'أخرى', 'Other'],
} as const;
const TABS = [
  ['OPEN', 'À traiter', 'قيد المعالجة', 'To handle'],
  ['REMOVED', 'Retirés', 'محذوفة', 'Removed'],
  ['KEPT', 'Gardés', 'مُبقاة', 'Kept'],
] as const;

/** Hours left of the 24 h promised to customers (negative: late). */
function hoursLeft(firstReportedAt: string): number {
  return Math.floor((Date.parse(firstReportedAt) + 24 * 3600_000 - Date.now()) / 3600_000);
}
function Deadline({ at, locale }: { readonly at: string; readonly locale: Locale }) {
  const left = hoursLeft(at);
  const tone = left < 0 || left < 6 ? 'badge--bad' : left < 18 ? 'badge--wait' : 'badge--good';
  return (
    <span className={`badge ${tone}`}>
      {left < 0
        ? lang(locale, `en retard de ${-left} h`, `متأخر ${-left} س`, `${-left} h late`)
        : lang(locale, `reste ${left} h`, `باقي ${left} س`, `${left} h left`)}
    </span>
  );
}

/** Admin › Contenus signalés: reported reviews, questions, answers and shops, within 24 h. */
export default async function ContentReports({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const status = params.status === 'REMOVED' || params.status === 'KEPT' ? params.status : 'OPEN';
  const result = await getContentReports(token, status)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const pick = (t: readonly [string, string, string]) => lang(locale, t[0], t[1], t[2]);
  return (
    <Shell locale={locale} currentPath="/admin/content-reports" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Contenus signalés', 'محتوى مُبلَّغ عنه', 'Reported content')}</h1>
          <p>
            {lang(
              locale,
              'Avis, questions, réponses de vendeurs et boutiques signalés par les clients. À traiter sous 24 h : c’est la promesse faite aux clients.',
              'تقييمات وأسئلة وإجابات بائعين ومتاجر أبلغ عنها الزبائن. يجب معالجتها خلال 24 ساعة: هذا ما وُعد به الزبائن.',
              'Reviews, questions, seller answers and shops reported by customers. Handle within 24 hours: that is what customers are promised.',
            )}
          </p>
        </div>
        <nav className="filter-chips" aria-label={lang(locale, 'Filtrer', 'تصفية', 'Filter')}>
          {TABS.map(([value, fr, ar, en]) => (
            <Link
              key={value}
              className={value === status ? 'chip active' : 'chip'}
              aria-current={value === status ? 'page' : undefined}
              href={href(`/admin/content-reports?status=${value}`, locale)}
            >
              {lang(locale, fr, ar, en)}
            </Link>
          ))}
        </nav>
      </div>
      {!result.items ? (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/content-reports" />
      ) : result.items.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon={ChatCenteredText}
            title={lang(locale, 'Rien à traiter.', 'لا شيء للمعالجة.', 'Nothing to handle.')}
          />
        </section>
      ) : (
        <section className="panel">
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label={lang(locale, 'Contenus signalés', 'محتوى مُبلَّغ عنه', 'Reported content')}
          >
            <table className="data-table content-reports">
              <thead>
                <tr>
                  <th scope="col">{lang(locale, 'Contenu', 'المحتوى', 'Content')}</th>
                  <th scope="col">{lang(locale, 'Raison', 'السبب', 'Reason')}</th>
                  <th scope="col" className="num">
                    {lang(locale, 'Signalements', 'البلاغات', 'Reports')}
                  </th>
                  {status === 'OPEN' && (
                    <th scope="col">{lang(locale, 'Délai', 'المهلة', 'Deadline')}</th>
                  )}
                  {status === 'OPEN' && (
                    <th scope="col" className="num">
                      {lang(locale, 'Décision', 'القرار', 'Decision')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={`${item.kind}-${item.targetId}`}>
                    <td>
                      <span className="content-report">
                        <small>
                          {pick(KIND[item.kind])} · {item.context}
                        </small>
                        {item.text && <span>« {item.text} »</span>}
                        {item.details.map((detail, index) => (
                          <small key={index} className="muted">
                            {lang(locale, 'Client', 'زبون', 'Customer')} : « {detail} »
                          </small>
                        ))}
                        {item.authorRemovals > 0 && (
                          <span className="badge badge--bad">
                            {lang(
                              locale,
                              `${item.authorRemovals} autre(s) contenu(s) de cet auteur déjà retiré(s)`,
                              `${item.authorRemovals} محتوى آخر لهذا الكاتب حُذف سابقًا`,
                              `${item.authorRemovals} other item(s) by this author already removed`,
                            )}
                          </span>
                        )}
                        {item.productSlug && (
                          <a
                            href={`${process.env['CUSTOMER_WEB_ORIGIN'] ?? ''}/product/${item.productSlug}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {lang(
                              locale,
                              'Voir sur la boutique',
                              'عرض في المتجر',
                              'See in the shop',
                            )}
                          </a>
                        )}
                      </span>
                    </td>
                    <td>{pick(REASON[item.reason])}</td>
                    <td className="num">{item.reports}</td>
                    {status === 'OPEN' && (
                      <td>
                        <Deadline at={item.firstReportedAt} locale={locale} />
                      </td>
                    )}
                    {status === 'OPEN' && (
                      <td className="num">
                        <DecideContentForm
                          kind={item.kind}
                          targetId={item.targetId}
                          locale={locale}
                          {...(item.sellerId && item.kind === 'SELLER'
                            ? { sellerHref: href(`/admin/sellers/${item.sellerId}`, locale) }
                            : {})}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted content-reports__note">
            {lang(
              locale,
              '« Retirer pour tous » cache le contenu partout ; chaque client qui l’a signalé voit la décision dans son compte. Un auteur qui récidive peut être suspendu depuis Comptes clients ou la fiche vendeur.',
              '«حذف للجميع» يخفي المحتوى في كل مكان؛ ويرى كل زبون أبلغ عنه القرار في حسابه. يمكن تعليق الكاتب المتكرر من حسابات الزبائن أو ملف البائع.',
              '“Remove for everyone” hides it everywhere; each customer who reported it sees the decision in their account. Repeat authors can be suspended from Customer accounts or the seller file.',
            )}
          </p>
        </section>
      )}
    </Shell>
  );
}
