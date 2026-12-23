import Link from 'next/link';
import type { CatalogProduct } from '@atlas/contracts';
import { ProductGrid } from './product-card';
import { PromoTabs } from './promo-tabs';
import { autoDiscountLine } from './auto-discount';
import { ShopMark } from './shop-mark';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { splitPromotions } from '@/lib/promotions';

/**
 * Promotions right under the home banner (owner, 2026-12-23, canvas QMz1gBAU1oMFZ5rHyQ6cPY), as
 * the big shops do: ending soonest, every reduced price, and the shops' automatic discounts.
 * Only running promotions with the shop's own regular price; no tab without content.
 */
export function HomePromotions({
  products,
  total,
  locale,
}: {
  readonly products: readonly CatalogProduct[];
  readonly total: number;
  readonly locale: Locale;
}) {
  const { ending, reduced, shops } = splitPromotions(products);
  if (reduced.length === 0 && shops.length === 0) return null;
  const tabs = [
    ending.length > 0 && {
      id: 'ending',
      label: lang(locale, 'Se terminent bientôt', 'تنتهي قريبًا', 'Ending soon'),
      panel: <ProductGrid locale={locale} products={ending.slice(0, 6)} showEnds />,
    },
    reduced.length > 0 && {
      id: 'reduced',
      label: lang(locale, 'Tous les prix réduits', 'كل الأسعار المخفّضة', 'All reduced prices'),
      panel: <ProductGrid locale={locale} products={reduced.slice(0, 6)} showEnds />,
    },
    shops.length > 0 && {
      id: 'shops',
      label: lang(locale, 'Remises des boutiques', 'تخفيضات المتاجر', 'Shop discounts'),
      panel: (
        <ul className="promo-shops">
          {shops.slice(0, 6).map(({ shop, discount }) => (
            <li key={shop.id}>
              <strong>−{discount.percentOff} %</strong>
              <span>
                {autoDiscountLine(discount, locale)}
                <ShopMark shop={shop} locale={locale} />
              </span>
              <Link href={localizedHref(`/store/${shop.slug}`, locale)}>
                {lang(locale, 'Voir la boutique', 'زيارة المتجر', 'Visit the shop')}
              </Link>
            </li>
          ))}
        </ul>
      ),
    },
  ].filter((tab) => tab !== false);
  const count = Math.max(total, reduced.length);
  return (
    <section className="promo-section" aria-labelledby="promo-title">
      <div className="promo-section__head">
        <h2 id="promo-title">{lang(locale, 'Promotions', 'العروض', 'Deals')}</h2>
        {count > 0 && (
          <span>
            {lang(
              locale,
              `${count} produit${count > 1 ? 's' : ''} à prix réduit en ce moment`,
              `${count} منتج بسعر مخفّض حاليًا`,
              `${count} product${count > 1 ? 's' : ''} on sale right now`,
            )}
          </span>
        )}
        <Link href={localizedHref('/search', locale, { promo: '1' })}>
          {lang(locale, 'Tout voir', 'عرض الكل', 'See all')}
        </Link>
      </div>
      <PromoTabs
        label={lang(locale, 'Type de promotion', 'نوع العرض', 'Kind of deal')}
        tabs={tabs}
      />
    </section>
  );
}
