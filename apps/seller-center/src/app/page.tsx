import Link from 'next/link';
import { headers } from 'next/headers';
import { Shell } from '@/components/shell';
import { authCopy } from '@/lib/auth-copy';
import { copy, href, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { getPublicSellerPlans } from '@/lib/api';
import { localAccountsEnabled } from '@/lib/security';
import { redirect } from 'next/navigation';
import { SellerDashboard } from '@/components/seller-dashboard';
import { accessToken, accountKind } from '@/lib/session';

const welcomeCopy = {
  fr: {
    steps: [
      ['Créez votre boutique', 'Présentez votre activité et vos coordonnées.'],
      ['Ajoutez vos produits', 'Fixez vos prix, votre stock et vos tarifs de livraison.'],
      [
        'Recevez vos commandes',
        'Acceptez les commandes, préparez les colis et suivez leur livraison.',
      ],
    ],
    pricing: 'Des tarifs clairs avant de commencer',
    free: 'Offre gratuite',
    pro: 'Offre Pro',
    offers: 'offres actives',
    month: 'par mois',
    commission: 'Commission standard',
    note: 'Les conditions propres à votre boutique et aux catégories sont indiquées dans Facturation. Le client paie le vendeur ou son livreur à la réception.',
    unavailable:
      'Les tarifs sont temporairement indisponibles. Vous pourrez les consulter avant de choisir une offre payante.',
  },
  en: {
    steps: [
      ['Create your shop', 'Introduce your business and contact details.'],
      ['Add your products', 'Set prices, stock and delivery rates.'],
      ['Receive orders', 'Accept orders, prepare parcels and track delivery.'],
    ],
    pricing: 'Clear pricing before you start',
    free: 'Free plan',
    pro: 'Pro plan',
    offers: 'active offers',
    month: 'per month',
    commission: 'Standard commission',
    note: 'Shop and category terms are shown in Billing. Customers pay the seller or courier on delivery.',
    unavailable:
      'Pricing is temporarily unavailable. You can review it before choosing a paid plan.',
  },
  ar: {
    steps: [
      ['أنشئ متجرك', 'عرّف بنشاطك ووسائل الاتصال بك.'],
      ['أضف منتجاتك', 'حدد الأسعار والمخزون ورسوم التوصيل.'],
      ['استقبل الطلبات', 'اقبل الطلبات وحضّر الطرود وتابع التوصيل.'],
    ],
    pricing: 'أسعار واضحة قبل البدء',
    free: 'الخطة المجانية',
    pro: 'خطة Pro',
    offers: 'عروض نشطة',
    month: 'شهريًا',
    commission: 'العمولة الأساسية',
    note: 'تظهر شروط متجرك والفئات في الفوترة. يدفع العميل للبائع أو الموصّل عند الاستلام.',
    unavailable: 'الأسعار غير متاحة مؤقتًا. يمكنك مراجعتها قبل اختيار خطة مدفوعة.',
  },
} as const;

export default async function Home({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const t = copy[locale];
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const token = await accessToken();
  const signedIn = Boolean(token);
  if (token) {
    // Staff land on their review queue; sellers (and older sessions) on their dashboard.
    if ((await accountKind()) === 'staff') redirect(href('/moderation', locale));
    return (
      <Shell locale={locale} currentPath="/" signedIn local={local}>
        <SellerDashboard token={token} locale={locale} />
      </Shell>
    );
  }
  const welcome = welcomeCopy[locale];
  const plans = await getPublicSellerPlans().catch(() => null);
  const percent = (bps: number) => `${new Intl.NumberFormat(locale).format(bps / 100)} %`;
  return (
    <Shell locale={locale} currentPath="/" signedIn={signedIn} local={local}>
      <section className="welcome">
        <span className="eyebrow">ATLAS DZ · {t.workspace}</span>
        <h1>{t.loggedOutTitle}</h1>
        <p>{t.loggedOutBody}</p>
        <div className="welcome-actions">
          <Link className="button" href={href('/register', locale)}>
            {authCopy[locale].becomeSeller}
          </Link>
          <Link className="button secondary" href={href('/login', locale)}>
            {authCopy[locale].signIn}
          </Link>
          {local && (
            <Link className="button secondary" href={href('/local-login', locale)}>
              {t.localLink}
            </Link>
          )}
        </div>
        <ol className="welcome-steps">
          {welcome.steps.map(([title, body]) => (
            <li key={title}>
              <h2>{title}</h2>
              <p>{body}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="welcome-pricing" aria-labelledby="pricing-title">
        <h2 id="pricing-title">{welcome.pricing}</h2>
        {plans ? (
          <div className="welcome-plans">
            <article>
              <h3>{welcome.free}</h3>
              <strong>{money(0, locale)}</strong>
              <p>
                {plans.freeOfferLimit} {welcome.offers}
              </p>
              <p>
                {welcome.commission} : {percent(plans.commissionBps)}
              </p>
            </article>
            <article>
              <h3>{welcome.pro}</h3>
              <strong>{money(plans.proPriceMinor, locale)}</strong>
              <p>{welcome.month}</p>
              <p>
                {welcome.commission} : {percent(plans.proCommissionBps)}
              </p>
            </article>
          </div>
        ) : (
          <p>{welcome.unavailable}</p>
        )}
        <p className="muted">{welcome.note}</p>
      </section>
    </Shell>
  );
}
