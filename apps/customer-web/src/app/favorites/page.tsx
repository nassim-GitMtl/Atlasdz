import type { Metadata } from 'next';
import { AccountLists } from '@/components/account-lists';
import { FavoritesView } from '@/components/favorites-view';
import { customerToken } from '@/lib/cart-api';
import { listWishlists } from '@/lib/wishlists-api';
import { SiteChrome } from '@/components/site-chrome';
import Link from 'next/link';
import { lang, localizedHref, resolveLocale, type SearchParams } from '@/lib/i18n';

export const metadata: Metadata = { robots: { index: false } };

export default async function Favorites({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  // Signed in: the lists kept on the account too (owner, 2026-12-18).
  const token = await customerToken();
  const lists = token ? await listWishlists(token).catch(() => null) : null;
  return (
    <SiteChrome locale={locale} pathname="/favorites" searchParams={params}>
      <div className="page-shell favorites-page">
        <h1>{lang(locale, 'Favoris', 'المفضلة', 'Favourites')}</h1>
        <p className="muted">
          {lang(
            locale,
            'Enregistrés sur cet appareil seulement, sans compte.',
            'محفوظة على هذا الجهاز فقط، دون حساب.',
            'Saved on this device only, no account needed.',
          )}
        </p>
        {token && (
          <p>
            <Link href={localizedHref('/following', locale)}>
              {lang(locale, 'Boutiques suivies →', 'المتاجر المتابَعة ←', 'Followed shops →')}
            </Link>
          </p>
        )}
        {lists && <AccountLists lists={lists} locale={locale} />}
        <FavoritesView locale={locale} />
      </div>
    </SiteChrome>
  );
}
