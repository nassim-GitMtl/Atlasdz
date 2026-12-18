import type { Metadata } from 'next';
import Link from 'next/link';
import { productsFor } from '@/components/account-lists';
import { ProductGrid } from '@/components/product-card';
import { SiteChrome } from '@/components/site-chrome';
import { customerToken } from '@/lib/cart-api';
import { listFollows, markFollowsSeen } from '@/lib/follows-api';
import { lang, localizedHref, resolveLocale, type SearchParams } from '@/lib/i18n';

export const metadata: Metadata = { robots: { index: false } };

/**
 * « Boutiques suivies » (owner, 2026-12-18): each followed shop with its newest products, how
 * many are new since the last visit and how many offers are on promotion now.
 */
export default async function Following({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = resolveLocale(query.lang);
  const token = await customerToken();
  const follows = token ? await listFollows(token).catch(() => null) : null;
  // Counted as seen once shown (the counts on this page are the ones from before).
  if (token && follows && follows.length > 0) await markFollowsSeen(token).catch(() => null);
  const products = follows ? await productsFor(follows.flatMap((f) => f.newest)) : [];
  return (
    <SiteChrome locale={locale} pathname="/following" searchParams={query}>
      <div className="page-shell favorites-page">
        <h1>{lang(locale, 'Boutiques suivies', 'المتاجر المتابَعة', 'Followed shops')}</h1>
        {!token ? (
          <p>
            <Link href={localizedHref('/login', locale, { next: '/following' })}>
              {lang(locale, 'Connectez-vous', 'سجّل الدخول', 'Sign in')}
            </Link>{' '}
            {lang(
              locale,
              'pour suivre vos boutiques préférées.',
              'لمتابعة متاجرك المفضلة.',
              'to follow your favourite shops.',
            )}
          </p>
        ) : !follows ? (
          <p className="notice error" role="alert">
            {lang(
              locale,
              'Liste indisponible. Réessayez.',
              'القائمة غير متاحة.',
              'Unavailable. Try again.',
            )}
          </p>
        ) : follows.length === 0 ? (
          <p className="muted">
            {lang(
              locale,
              'Vous ne suivez aucune boutique. Touchez « Suivre la boutique » sur la page d’une boutique.',
              'لا تتابع أي متجر. المس « تابع المتجر » في صفحة المتجر.',
              'You follow no shops yet. Tap « Follow the shop » on a shop page.',
            )}
          </p>
        ) : (
          follows.map((follow) => {
            const items = follow.newest.flatMap((slug) => products.filter((p) => p.slug === slug));
            return (
              <section key={follow.shop.slug} className="account-list">
                <h2>
                  <Link href={localizedHref(`/store/${follow.shop.slug}`, locale)}>
                    {follow.shop.name}
                  </Link>
                </h2>
                <p className="muted">
                  {follow.newProducts > 0 &&
                    lang(
                      locale,
                      `${follow.newProducts} nouveauté(s) depuis votre dernière visite`,
                      `${follow.newProducts} جديد منذ زيارتك الأخيرة`,
                      `${follow.newProducts} new since your last visit`,
                    )}
                  {follow.newProducts > 0 && follow.promotions > 0 && ' · '}
                  {follow.promotions > 0 &&
                    lang(
                      locale,
                      `${follow.promotions} promotion(s) en cours`,
                      `${follow.promotions} عرض جارٍ`,
                      `${follow.promotions} promotion(s) on now`,
                    )}
                </p>
                {items.length > 0 && <ProductGrid products={items} locale={locale} />}
              </section>
            );
          })
        )}
      </div>
    </SiteChrome>
  );
}
