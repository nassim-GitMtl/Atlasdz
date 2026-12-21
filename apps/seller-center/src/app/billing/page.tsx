import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Statement } from '@atlas/contracts';
import { PlanButton, AdTopupForm, ProBannerForm } from '@/components/billing-forms';
import { BillLines } from '@/components/bill-lines';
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

/**
 * "Abonnement et factures" (approved canvas EDjqPJg5qiN7FN6SWesqmN; restructured 2026-12-10):
 * 1 Abonnement, 2 En cours ce mois (lines by days), 3 Factures (lines), then ad credit and Pro.
 */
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
  const sub = b?.subscription ?? null;
  const waiting = (b?.promotions ?? []).filter((p) => p.status === 'REQUESTED');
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
                  'Vos frais dépendent de votre formule, de vos options payantes et des commissions applicables. Un relevé par mois.',
                  'تعتمد الرسوم على خطتك وخياراتك المدفوعة والعمولات المطبقة. كشف واحد كل شهر.',
                  'Your fees depend on your plan, paid options and applicable commissions. One statement per month.',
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
          {/* 1 · Abonnement (billing restructure, approved 2026-12-10) */}
          <section className="panel panel--pad billing-block" aria-labelledby="plan">
            <h2 id="plan">
              <span className="billing-step">1</span>
              {lang(locale, 'Abonnement', 'الاشتراك', 'Plan')}
            </h2>
            <div className="sub-status">
              {sub?.status === 'ACTIVE' ? (
                <>
                  <p>
                    <strong>Pro</strong> ·{' '}
                    {lang(locale, 'actif depuis le', 'مفعّل منذ', 'active since')}{' '}
                    {day(sub.startsAt, locale)}
                  </p>
                  <p className="muted">
                    {money(sub.monthlyPriceMinor, locale)} / {lang(locale, 'mois', 'شهر', 'month')}{' '}
                    · {lang(locale, 'compté au jour près', 'يُحسب باليوم', 'counted by the day')}
                  </p>
                  {sub.endRequestedAt ? (
                    <>
                      <p>
                        <span className="badge badge--wait">
                          {lang(
                            locale,
                            'Retour au Gratuit demandé — en attente de validation',
                            'طُلبت العودة إلى المجاني — بانتظار الموافقة',
                            'Back to Free requested — waiting for approval',
                          )}
                        </span>
                      </p>
                      <PlanButton
                        locale={locale}
                        plan="PRO"
                        label={lang(locale, 'Garder Pro', 'الإبقاء على Pro', 'Keep Pro')}
                      />
                    </>
                  ) : (
                    <PlanButton
                      locale={locale}
                      plan="FREE"
                      label={lang(
                        locale,
                        'Revenir au Gratuit (demande à valider)',
                        'العودة إلى المجاني (طلب للموافقة)',
                        'Back to Free (request to approve)',
                      )}
                    />
                  )}
                </>
              ) : sub?.status === 'REQUESTED' ? (
                <>
                  <p>
                    <strong>{lang(locale, 'Gratuit', 'مجاني', 'Free')}</strong> ·{' '}
                    {lang(locale, 'demande Pro envoyée le', 'أُرسل طلب Pro في', 'Pro requested on')}{' '}
                    {day(sub.requestedAt, locale)}
                  </p>
                  <p>
                    <span className="badge badge--wait">
                      {lang(
                        locale,
                        'En attente de validation Atlas DZ',
                        'بانتظار موافقة Atlas DZ',
                        'Waiting for Atlas DZ approval',
                      )}
                    </span>
                  </p>
                  <PlanButton
                    locale={locale}
                    plan="FREE"
                    label={lang(locale, 'Annuler la demande', 'إلغاء الطلب', 'Cancel the request')}
                  />
                </>
              ) : (
                <>
                  <p>
                    <strong>{lang(locale, 'Gratuit', 'مجاني', 'Free')}</strong>
                    {sub?.status === 'REJECTED' && sub.reason
                      ? ` · ${lang(locale, 'demande Pro refusée', 'رُفض طلب Pro', 'Pro request refused')} : « ${sub.reason} »`
                      : ''}
                  </p>
                  <p className="muted">
                    {lang(
                      locale,
                      'Pro commence le jour où l’équipe valide votre demande ; vous payez les jours utilisés.',
                      'يبدأ Pro يوم موافقة الفريق على طلبك؛ وتدفع الأيام المستعملة.',
                      'Pro starts the day the team approves your request; you pay the days used.',
                    )}
                  </p>
                </>
              )}
            </div>
            <div className="plan-grid" aria-label={lang(locale, 'Formules', 'الباقات', 'Plans')}>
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
                  <li>
                    {lang(locale, 'Offres illimitées', 'عروض غير محدودة', 'Unlimited offers')}
                  </li>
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
                {b.plan === 'FREE' && sub?.status !== 'REQUESTED' && (
                  <PlanButton
                    locale={locale}
                    plan="PRO"
                    label={lang(
                      locale,
                      'Demander Pro (validé par Atlas DZ)',
                      'طلب Pro (بموافقة Atlas DZ)',
                      'Ask for Pro (approved by Atlas DZ)',
                    )}
                    primary
                  />
                )}
              </article>
            </div>
          </section>
          {/* 2 · En cours ce mois */}
          <section className="panel panel--pad bill billing-block" aria-labelledby="month">
            <div className="bill__head">
              <h2 id="month">
                <span className="billing-step">2</span>
                {lang(locale, 'En cours ce mois', 'هذا الشهر', 'This month so far')} ·{' '}
                {monthName(b.current.month, locale)}
              </h2>
              <span className="muted">
                {lang(
                  locale,
                  'Compté jusqu’à aujourd’hui · facture le 1er du mois suivant',
                  'محسوب حتى اليوم · الفاتورة في أول الشهر التالي',
                  'Counted up to today · bill on the 1st of next month',
                )}
              </span>
            </div>
            <BillLines
              lines={b.current.lines ?? []}
              locale={locale}
              deliveredOrders={b.current.deliveredOrders}
              totalMinor={b.current.totalMinor}
              totalLabel={lang(
                locale,
                'Estimation à ce jour',
                'التقدير حتى اليوم',
                'Estimate to date',
              )}
            />
            {waiting.length > 0 && (
              <p className="muted">
                {lang(
                  locale,
                  `${waiting.length} mise(s) en avant en attente de validation : facturée(s) à partir du jour validé.`,
                  `${waiting.length} إبراز بانتظار الموافقة: يُفوتر من يوم الموافقة.`,
                  `${waiting.length} promotion(s) waiting for approval: billed from the day approved.`,
                )}{' '}
                <Link href={href('/promote', locale)}>{lang(locale, 'Voir', 'عرض', 'See')}</Link>
              </p>
            )}
            <div className="bill__pay">
              <strong>{lang(locale, 'Comment payer', 'طريقة الدفع', 'How to pay')}</strong>
              <p style={{ whiteSpace: 'pre-line' }}>
                {b.settings.paymentDetails ||
                  lang(
                    locale,
                    'Les instructions de paiement ne sont pas encore disponibles. Attendez des coordonnées vérifiées avant tout versement.',
                    'تعليمات الدفع غير متاحة بعد. انتظر بيانات دفع مؤكدة قبل تحويل أي مبلغ.',
                    'Payment instructions are not available yet. Wait for verified payment details before sending money.',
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
          {/* 3 · Factures */}
          <section className="panel panel--pad billing-block" aria-labelledby="history">
            <h2 id="history">
              <span className="billing-step">3</span>
              {lang(locale, 'Factures', 'الفواتير', 'Bills')}
            </h2>
            {b.statements.length === 0 ? (
              <p className="muted">
                {lang(
                  locale,
                  'Aucune facture pour l’instant.',
                  'لا توجد فواتير بعد.',
                  'No bills yet.',
                )}
              </p>
            ) : (
              <div className="bill__history">
                {b.statements.map((s) => {
                  const st = status(s, locale);
                  const lines =
                    s.lines && s.lines.length > 0
                      ? s.lines
                      : // Bills closed before the lines existed: their three amounts.
                        [
                          { kind: 'COMMISSION' as const, amountMinor: s.commissionMinor },
                          { kind: 'PROMOTION' as const, amountMinor: s.promotionsMinor },
                          { kind: 'PLAN' as const, amountMinor: s.planMinor },
                        ]
                          .filter((line) => line.amountMinor > 0)
                          .map((line) => ({
                            ...line,
                            place: null,
                            title: null,
                            startsOn: null,
                            endsOn: null,
                            days: null,
                            unitMinor: null,
                          }));
                  return (
                    <details key={s.statementId ?? s.month} className="bill-item">
                      <summary>
                        <span>
                          {monthName(s.month, locale)} · <span className="mono">{s.reference}</span>
                        </span>
                        <span className="bill__state">
                          <strong>{money(s.totalMinor, locale)}</strong>
                          <span className={`badge badge--${st.tone}`}>{st.text}</span>
                        </span>
                      </summary>
                      <BillLines
                        lines={lines}
                        locale={locale}
                        deliveredOrders={s.deliveredOrders}
                        totalMinor={s.totalMinor}
                        totalLabel={lang(locale, 'Total', 'المجموع', 'Total')}
                      />
                    </details>
                  );
                })}
              </div>
            )}
          </section>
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
        </div>
      )}
    </Shell>
  );
}
