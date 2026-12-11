import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell';
import { ShopProfileForm } from '@/components/shop-profile-form';
import { ServiceState } from '@/components/states';
import { getShopProfile } from '@/lib/api';
import { sellerAccount } from '@/lib/auth';
import { shopPage } from '@/lib/shop-links';
import { href, lang, localeFrom, type SearchParams } from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** Ma boutique: the shop's name, descriptions and logo (approved by staff before publishing). */
export default async function Shop({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = localeFrom(params.lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await getShopProfile(token)
    .then((profile) => ({ profile, error: undefined }))
    .catch((error: unknown) => ({ profile: undefined, error }));
  const account = await sellerAccount(token).catch(() => null);
  return (
    <Shell locale={locale} currentPath="/shop" signedIn local={local}>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Ma boutique', 'متجري', 'My shop')}</h1>
          <p>
            {lang(
              locale,
              'Nom, présentation et logo affichés sur votre page boutique. Chaque modification est vérifiée par l’équipe Atlas DZ avant d’être publiée.',
              'الاسم والتقديم والشعار المعروضة في صفحة متجرك. يراجع فريق Atlas DZ كل تعديل قبل نشره.',
              'Name, presentation and logo shown on your shop page. The Atlas DZ team checks every change before it is published.',
            )}
          </p>
        </div>
        {account?.status === 'APPROVED' && account.slug && (
          <a
            className="button secondary"
            href={shopPage(`/store/${account.slug}`, locale)}
            target="_blank"
            rel="noopener"
          >
            {lang(locale, 'Voir ma boutique', 'عرض متجري', 'View my shop')} ↗
          </a>
        )}
      </div>
      {result.profile ? (
        <section className="panel panel--pad">
          <ShopProfileForm profile={result.profile} locale={locale} />
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/shop" />
      )}
    </Shell>
  );
}
