import Link from 'next/link';
import { ProductPhoto } from '@/components/product-photo';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { verifiedLabel } from '@/lib/verified-seller';

interface Shop {
  readonly slug: string;
  readonly name: string;
  readonly logoUrl?: string | null | undefined;
  readonly verifiedAt?: string | null | undefined;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');

function Logo({ shop, size }: { readonly shop: Shop; readonly size: number }) {
  return (
    <span className="shop-mark__logo" style={{ width: size, height: size }} aria-hidden="true">
      {shop.logoUrl ? (
        <ProductPhoto src={shop.logoUrl} alt="" width={size * 2} height={size * 2} />
      ) : (
        initials(shop.name)
      )}
    </span>
  );
}

function Tick({
  locale,
  verifiedAt,
}: {
  readonly locale: Locale;
  readonly verifiedAt?: string | null | undefined;
}) {
  // Only when staff checked the shop's register and NIF (never invented).
  if (!verifiedAt) return null;
  return (
    <svg className="shop-mark__tick" viewBox="0 0 16 16" width="14" height="14" role="img">
      <title>{verifiedLabel(locale)}</title>
      <path
        d="M8 1.2 9.8 2.6l2.3-.1.7 2.2 1.9 1.3-.8 2.1.8 2.1-1.9 1.3-.7 2.2-2.3-.1L8 14.8l-1.8-1.4-2.3.1-.7-2.2L1.3 10l.8-2.1-.8-2.1 1.9-1.3.7-2.2 2.3.1Z"
        fill="currentColor"
      />
      <path
        d="m5.3 8.2 1.9 1.9 3.6-3.8"
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The shop on a product card (owner, 2026-12-22): logo, bold name, tick when verified. */
export function ShopMark({ shop, locale }: { readonly shop: Shop; readonly locale: Locale }) {
  return (
    <Link
      prefetch={false}
      className="shop-mark"
      href={localizedHref(`/store/${shop.slug}`, locale)}
    >
      <Logo shop={shop} size={20} />
      <span className="shop-mark__name">{shop.name}</span>
      <Tick locale={locale} verifiedAt={shop.verifiedAt} />
      <span aria-hidden="true">›</span>
    </Link>
  );
}

/** The shop under the price on the product page: real rating only, when it has reviews. */
export function ShopPanel({
  shop,
  rating,
  locale,
}: {
  readonly shop: Shop;
  readonly rating: { readonly average: number | null; readonly count: number } | null;
  readonly locale: Locale;
}) {
  return (
    <section className="shop-panel" aria-label={lang(locale, 'La boutique', 'المتجر', 'The shop')}>
      <Logo shop={shop} size={44} />
      <div className="shop-panel__text">
        <p className="shop-panel__name">
          {shop.name} <Tick locale={locale} verifiedAt={shop.verifiedAt} />
        </p>
        {rating && rating.average !== null && rating.count > 0 && (
          <p className="shop-panel__rating">
            ★ {rating.average.toFixed(1)} ·{' '}
            {lang(
              locale,
              `${rating.count} avis`,
              `${rating.count} تقييم`,
              `${rating.count} reviews`,
            )}
          </p>
        )}
      </div>
      <Link
        className="button button--secondary shop-panel__go"
        href={localizedHref(`/store/${shop.slug}`, locale)}
      >
        {lang(locale, 'Voir la boutique', 'زيارة المتجر', 'Visit the shop')} ›
      </Link>
    </section>
  );
}
