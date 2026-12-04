import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Statement } from '@atlas/contracts';
import { PlanButton, AdTopupForm, ProBannerForm } from '@/components/billing-forms';
import { CreditHistory } from '@/components/credit-history';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getSellerBilling } from '@/lib/api';
import {
  href,
  intlLocale,
  lang,
  localeFrom,
  money,
  type Locale,
  type SearchParams,
} from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

const percent = (bps: number, locale: Locale) =>
  `${new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 2 }).format(bps / 100)} %`;
const monthName = (month: string, locale: Locale) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString(intlLocale(locale), {
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Algiers',
  });
const day = (iso: string | null, locale: Locale) =>
  iso
    ? new Date(iso).toLocaleDateString(intlLocale(locale), {
        day: 'numeric',
        month: 'short',
        timeZone: 'Africa/Algiers',
      })
    : '';

function status(s: Statement, locale: Locale) {
  if (s.status === 'PAID')
    return {
      tone: 'good',
      text: `${lang(locale, 'Payé le', 'دُفع في', 'Paid on')} ${day(s.paidAt, locale)}`,
    };
  if (s.status === 'NOTHING_DUE')
    return { tone: 'plain', text: lang(locale, 'Rien à payer', 'لا شيء للدفع', 'Nothing to pay') };
  if (s.status === 'OVERDUE')
    return { tone: 'bad', text: lang(locale, 'En retard', 'متأخر', 'Overdue') };
  return {
    tone: 'wait',
    text: `${lang(locale, 'À payer avant le', 'يُدفع قبل', 'Due by')} ${day(s.dueAt, locale)}`,
  };
}

/** "Abonnement et factures" (approved canvas EDjqPJg5qiN7FN6SWesqmN). */
export default async function Billing({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getSellerBilling(token)
    .then((billing) => ({ billing, error: undefined }))
    .catch((error: unknown) => ({ billing: undefined, error }));
  const b = result.billing;
  return (
    <Shell locale={locale} currentPath="/billing" signedIn local={local}>
      {!b ? (
        <ServiceState error={result.error} locale={locale} retryPath="/billing" />
      ) : (
        <div className="billing-page">
          <div className="page-heading">
            <div>
              <h1>
                {lang(locale, 'Abonnement et factures', 'الاشتراك والفواتير', 'Plan and bills')}
              </h1>
              <p>
                {lang(
                  locale,
                  'Vous ne payez que quand vous vendez. Un relevé par mois, payé par CCP, BaridiMob ou virement.',
                  'تدفع فقط عندما تبيع. كشف واحد كل شهر، يُدفع عبر CCP أو BaridiMob أو تحويل.',
                  'You pay only when you sell. One statement a month, paid by CCP, BaridiMob or transfer.',
                )}
              </p>
            </div>
          </div>
          {b.paused && (
            <p role="alert" className="notice error">
              {lang(
                locale,
                'Vos offres sont en pause : un relevé n’est pas payé. Elles reviennent dès que le paiement est enregistré.',
                'عروضك متوقفة: كشف غير مدفوع. تعود بمجرد تسجيل الدفع.',
                'Your offers are paused: a statement is unpaid. They come back once the payment is recorded.',
              )}
            </p>
          )}
          <section className="panel panel--pad">
            <div className="ad-credit__head">
              <h2>{lang(locale, 'Crédit publicitaire', 'رصيد الإعلانات', 'Advertising credit')}</h2>
              <p className="ad-credit__balance">
                <span>{lang(locale, 'Solde', 'الرصيد', 'Balance')}</span>
                <strong>{money(b.adCreditMinor, locale)}</strong>
              </p>
            </div>
            <p>
              {lang(
                locale,
                'Déclarez un versement déjà effectué. Le crédit est disponible après vérification par notre équipe et déduit des publicités à la clôture du mois, avant tout nouveau paiement. Il ne couvre ni commission ni abonnement. Aucun paiement en ligne ici.',
                'صرّح بدفع أتممته. يصبح الرصيد متاحًا بعد تحقق فريقنا ويخصم من الإعلانات عند إغلاق الشهر قبل أي دفع جديد. لا يغطي العمولة أو الاشتراك. لا يوجد دفع إلكتروني هنا.',
                'Declare a payment already made. Credit becomes available after staff verification and is deducted from advertising when the month closes, before any new payment. It does not cover commission or subscriptions. No online payment here.',
              )}
            </p>
            {b.settings.paymentDetails && <p className="notice">{b.settings.paymentDetails}</p>}
            <AdTopupForm locale={locale} />
            {b.creditHistory.length > 0 && (
              <>
                <h3>{lang(locale, 'Mouvements du crédit', 'حركات الرصيد', 'Credit movements')}</h3>
                <CreditHistory entries={b.creditHistory} locale={locale} />
              </>
            )}
            {b.topups.some((topup) => topup.status !== 'CONFIRMED') && (
              <h3>
                {lang(locale, 'Versements déclarés', 'الدفعات المصرّح بها', 'Declared payments')}
              </h3>
            )}
            {b.topups.some((topup) => topup.status !== 'CONFIRMED') && (
              <ul className="plain-list ad-credit__history">
                {b.topups
                  .filter((topup) => topup.status !== 'CONFIRMED')
                  .map((topup) => (
                    <li key={topup.id}>
                      <bdi className="mono">{topup.reference}</bdi>
                      <span>{money(topup.amountMinor, locale)}</span>
                      <span
                        className={`badge badge--${topup.status === 'CONFIRMED' ? 'good' : topup.status === 'REQUESTED' ? 'wait' : 'bad'}`}
                      >
                        {topup.status === 'REQUESTED'
                          ? lang(locale, 'À vérifier', 'قيد التحقق', 'Awaiting verification')
                          : topup.status === 'CONFIRMED'
                            ? lang(locale, 'Confirmé', 'مؤكد', 'Confirmed')
                            : lang(locale, 'Refusé', 'مرفوض', 'Rejected')}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </section>
          {b.plan === 'PRO' && (
            <section className="panel panel--pad">
              <h2>Pro</h2>
              <p>
                {lang(
                  locale,
                  'Une mise en avant de 7 jours maximum offerte chaque mois (hors pack, boutique et bannière payante).',
                  'إبراز واحد حتى 7 أيام مجانًا كل شهر (عدا الباقات والمتجر واللافتة المدفوعة).',
                  'One promotion of up to 7 days free each month (excluding packs, featured shops and paid banners).',
                )}
              </p>
              <ProBannerForm locale={locale} text={b.proBanner} />
              <Link className="button secondary" href="/promote/export">
                {lang(
                  locale,
                  'Exporter les résultats publicitaires (CSV)',
                  'تصدير نتائج الإعلانات (CSV)',
                  'Export advertising results (CSV)',
                )}
              </Link>
            </section>
          )}
          <section className="plan-grid" aria-label={lang(locale, 'Formules', 'الباقات', 'Plans')}>
            <article className={`plan-card${b.plan === 'FREE' ? ' is-current' : ''}`}>
              <header>
                <h2>{lang(locale, 'Gratuit', 'مجاني', 'Free')}</h2>
                {b.plan === 'FREE' && (
                  <span className="plan-tag">
                    {lang(locale, 'Votre formule', 'باقتك', 'Your plan')}
                  </span>
                )}
              </header>
              <strong className="plan-price">
                {money(0, locale)} <small>/ {lang(locale, 'mois', 'شهر', 'month')}</small>
              </strong>
              <ul>
                <li>
                  {lang(locale, 'Jusqu’à', 'حتى', 'Up to')} {b.offerLimit}{' '}
                  {lang(locale, 'offres en vente', 'عرضًا للبيع', 'offers on sale')}
                  {b.plan === 'FREE' && ` (${b.offerCount} / ${b.offerLimit})`}
                </li>
                <li>
                  {lang(locale, 'Commission', 'العمولة', 'Commission')} :{' '}
                  {percent(b.settings.commissionBps, locale)}
                  {b.settings.commissionBps === 0 &&
                    ` (${lang(locale, 'offre de lancement', 'عرض الإطلاق', 'launch offer')})`}
                </li>
                <li>
                  {lang(
                    locale,
                    'Toutes les fonctions de vente et de livraison',
                    'كل وظائف البيع والتوصيل',
                    'Every selling and delivery feature',
                  )}
                </li>
              </ul>
              {b.plan === 'PRO' && (
                <PlanButton
                  locale={locale}
                  plan="FREE"
                  label={lang(locale, 'Revenir au Gratuit', 'العودة إلى المجاني', 'Back to Free')}
                />
              )}
            </article>
            <article className={`plan-card${b.plan === 'PRO' ? ' is-current' : ''}`}>
              <header>
                <h2>Pro</h2>
                <span className="plan-tag plan-tag--pro">
                  {b.plan === 'PRO'
                    ? lang(locale, 'Votre formule', 'باقتك', 'Your plan')
                    : lang(
                        locale,
                        'Badge Pro sur la boutique',
                        'شارة Pro على المتجر',
                        'Pro badge on your shop',
                      )}
                </span>
              </header>
              <strong className="plan-price">
                {money(b.settings.proPriceMinor, locale)}{' '}
                <small>/ {lang(locale, 'mois', 'شهر', 'month')}</small>
              </strong>
              <ul>
                <li>{lang(locale, 'Offres illimitées', 'عروض غير محدودة', 'Unlimited offers')}</li>
                <li>
                  {lang(locale, 'Commission', 'العمولة', 'Commission')} :{' '}
                  {percent(b.settings.proCommissionBps, locale)}
                </li>
                <li>
                  {lang(
                    locale,
                    '1 mise en avant de 7 jours offerte chaque mois',
                    'إبراز واحد لمدة 7 أيام مجانًا كل شهر',
                    'One 7-day promotion free each month',
                  )}
                </li>
              </ul>
              {b.plan === 'FREE' && (
                <PlanButton
                  locale={locale}
                  plan="PRO"
                  label={lang(locale, 'Passer à Pro', 'الانتقال إلى Pro', 'Switch to Pro')}
                  primary
                />
              )}
            </article>
          </section>
          <section className="panel panel--pad bill" aria-labelledby="month">
            <div className="bill__head">
              <h2 id="month">
                {monthName(b.current.month, locale)} —{' '}
                {lang(locale, 'en cours', 'جارٍ', 'in progress')}
              </h2>
              <span className="muted">
                {lang(
                  locale,
                  'Relevé envoyé le 1er du mois suivant',
                  'يُرسل الكشف في أول الشهر التالي',
                  'Statement sent on the 1st of next month',
                )}
              </span>
            </div>
            <div className="table-scroll">
              <table className="data-table bill__table">
                <tbody>
                  <tr>
                    <td>{lang(locale, 'Commission', 'العمولة', 'Commission')}</td>
                    <td className="muted">
                      {b.current.deliveredOrders}{' '}
                      {lang(locale, 'commandes livrées', 'طلبات مُسلَّمة', 'delivered orders')} ·{' '}
                      {money(b.current.salesMinor, locale)} · {percent(b.commissionBps, locale)}
                    </td>
                    <td className="num strong">{money(b.current.commissionMinor, locale)}</td>
                  </tr>
                  <tr>
                    <td>{lang(locale, 'Mises en avant', 'الإبراز', 'Promotions')}</td>
                    <td className="muted">
                      <Link href={href('/promote', locale)}>
                        {lang(
                          locale,
                          'Voir mes mises en avant',
                          'عرض إبرازاتي',
                          'See my promotions',
                        )}
                      </Link>
                    </td>
                    <td className="num strong">{money(b.current.promotionsMinor, locale)}</td>
                  </tr>
                  <tr>
                    <td>{lang(locale, 'Formule', 'الباقة', 'Plan')}</td>
                    <td className="muted">
                      {b.plan === 'PRO' ? 'Pro' : lang(locale, 'Gratuit', 'مجاني', 'Free')}
                    </td>
                    <td className="num strong">{money(b.current.planMinor, locale)}</td>
                  </tr>
                  <tr className="bill__total">
                    <td>{lang(locale, 'Total du mois', 'مجموع الشهر', 'Month total')}</td>
                    <td />
                    <td className="num">{money(b.current.totalMinor, locale)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="bill__pay">
              <strong>{lang(locale, 'Comment payer', 'طريقة الدفع', 'How to pay')}</strong>
              <p style={{ whiteSpace: 'pre-line' }}>
                {b.settings.paymentDetails ||
                  lang(
                    locale,
                    'Les coordonnées de paiement (CCP, RIP) seront indiquées ici.',
                    'ستظهر هنا بيانات الدفع (CCP، RIP).',
                    'Payment details (CCP, RIP) will be shown here.',
                  )}
              </p>
              <small className="muted">
                {lang(
                  locale,
                  `Indiquez la référence du relevé. À payer dans les ${b.settings.graceDays} jours ; sans paiement, vos offres sont mises en pause, puis reprises dès le paiement enregistré.`,
                  `اذكر مرجع الكشف. يُدفع خلال ${b.settings.graceDays} يومًا؛ وإلا تتوقف عروضك ثم تعود بعد تسجيل الدفع.`,
                  `Quote the statement reference. Due within ${b.settings.graceDays} days; unpaid, your offers pause until the payment is recorded.`,
                )}
              </small>
            </div>
          </section>
          <section className="panel panel--pad" aria-labelledby="history">
            <h2 id="history">
              {lang(locale, 'Relevés précédents', 'الكشوف السابقة', 'Past statements')}
            </h2>
            {b.statements.length === 0 ? (
              <p className="muted">
                {lang(
                  locale,
                  'Aucun relevé pour l’instant.',
                  'لا توجد كشوف بعد.',
                  'No statements yet.',
                )}
              </p>
            ) : (
              <ul className="plain-list bill__history">
                {b.statements.map((s) => {
                  const st = status(s, locale);
                  return (
                    <li key={s.statementId ?? s.month}>
                      <span>
                        {monthName(s.month, locale)} · <span className="mono">{s.reference}</span>
                      </span>
                      <span className="bill__state">
                        <strong>
                          {money(s.totalMinor, locale)}
                          {s.adCreditMinor > 0 && (
                            <small>
                              {' '}
                              · {lang(
                                locale,
                                'crédit déduit',
                                'الرصيد المخصوم',
                                'credit applied',
                              )}: {money(s.adCreditMinor, locale)}
                            </small>
                          )}
                        </strong>
                        <span className={`badge badge--${st.tone}`}>{st.text}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </Shell>
  );
}
