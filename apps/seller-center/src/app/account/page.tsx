import Link from 'next/link';
import { redirect } from 'next/navigation';
import { HolidayForm } from '@/components/holiday-form';
import { SocialsForm } from '@/components/socials-form';
import { WhatsappForm } from '@/components/whatsapp-form';
import { PhonesForm } from '@/components/phones-form';
import { LegalForm } from '@/components/legal-form';
import { sellerLegalRequired } from '@/lib/seller-legal';
import { orderDate } from '@/lib/orders-copy';
import { PasswordForm } from '@/components/password-form';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { sellerAccount } from '@/lib/auth';
import { authCopy } from '@/lib/auth-copy';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken, accountKind } from '@/lib/session';

export default async function Account({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const t = authCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  // Staff accounts have no shop: only the password section applies to them.
  if ((await accountKind()) === 'staff')
    return (
      <Shell locale={locale} currentPath="/account" signedIn>
        <section className="account-workspace">
          <div className="page-heading">
            <div>
              <h1>{lang(locale, 'Mon compte', 'حسابي', 'My account')}</h1>
              <p>
                {lang(
                  locale,
                  'Gérez la sécurité de votre accès',
                  'إدارة أمان حسابك',
                  'Manage your account security',
                )}
              </p>
            </div>
          </div>
          <div className="panel panel--pad">
            <PasswordForm locale={locale} />
          </div>
        </section>
      </Shell>
    );
  const account = await sellerAccount(token).catch((error: unknown) => ({ error }));
  return (
    <Shell locale={locale} currentPath="/account" signedIn>
      {'error' in account ? (
        <ServiceState error={account.error} locale={locale} retryPath="/account" />
      ) : (
        <section className="account-workspace">
          <div className="page-heading">
            <div>
              <h1>{t.accountTitle}</h1>
              <p>
                {lang(
                  locale,
                  'Identité, disponibilité et sécurité de votre boutique',
                  'هوية متجرك وتوفره وأمانه',
                  'Your shop identity, availability and security',
                )}
              </p>
            </div>
          </div>
          <div className="account-overview panel panel--pad">
            <p
              role="status"
              className={account.status === 'APPROVED' ? 'notice success' : 'notice'}
            >
              {t[account.status]}
            </p>
            {account.status === 'APPROVED' && (
              <Link className="button" href={href('/offers', locale)}>
                {t.goOffers}
              </Link>
            )}
            {account.role === 'STAFF' && (
              <p className="notice">
                {lang(
                  locale,
                  'Vous êtes membre de l’équipe : vous traitez les commandes, la livraison et l’aide. Les réglages de la boutique sont réservés au propriétaire.',
                  'أنت عضو في الفريق: تعالج الطلبات والتوصيل والمساعدة. إعدادات المتجر خاصة بالمالك.',
                  'You are a team member: you handle orders, delivery and help. Shop settings are for the owner.',
                )}
              </p>
            )}
          </div>
          <div className="account-sections">
            {account.role !== 'STAFF' && (
              <section className="panel panel--pad" id="phones">
                <PhonesForm locale={locale} phones={account.phones} />
              </section>
            )}
            {account.role !== 'STAFF' && (
              <section className="panel panel--pad" id="whatsapp">
                <WhatsappForm locale={locale} whatsapp={account.whatsapp} />
              </section>
            )}
            {account.role !== 'STAFF' && (
              <section className="panel panel--pad" id="socials">
                <SocialsForm locale={locale} socials={account.socials} />
              </section>
            )}
            {account.status === 'APPROVED' && account.role !== 'STAFF' && (
              <section className="panel panel--pad">
                <HolidayForm locale={locale} holidayUntil={account.holidayUntil} />
              </section>
            )}
            {account.status === 'APPROVED' && account.role !== 'STAFF' && (
              <section className="panel panel--pad">
                {/* Name, descriptions and logo now change together, after staff approval. */}
                <h2>{lang(locale, 'Ma boutique', 'متجري', 'My shop')}</h2>
                <p>
                  {lang(
                    locale,
                    'Nom, présentation et logo : modifiez-les dans Ma boutique (validés par l’équipe avant publication).',
                    'الاسم والتقديم والشعار: عدّلها في «متجري» (يراجعها الفريق قبل النشر).',
                    'Name, presentation and logo: change them in My shop (approved by the team before publishing).',
                  )}
                </p>
                <Link className="button secondary" href={href('/shop', locale)}>
                  {lang(locale, 'Ouvrir Ma boutique', 'فتح متجري', 'Open My shop')}
                </Link>
              </section>
            )}
            {account.role !== 'STAFF' && sellerLegalRequired() && (
              <section className="panel panel--pad">
                <LegalForm
                  locale={locale}
                  legal={account.legal}
                  verification={
                    account.verification
                      ? {
                          date: orderDate(account.verification.verifiedAt, locale),
                          current: account.verification.current,
                        }
                      : null
                  }
                />
              </section>
            )}
            <section className="panel panel--pad">
              <PasswordForm locale={locale} />
            </section>
          </div>
        </section>
      )}
    </Shell>
  );
}
