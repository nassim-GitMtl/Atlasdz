import Link from 'next/link';
import { href, lang, type Locale } from '@/lib/i18n';

/** Admin › Livraison: the two pages. */
export function DeliveryTabs({
  locale,
  current,
}: {
  readonly locale: Locale;
  readonly current: 'couriers' | 'prices';
}) {
  return (
    <nav className="filter-chips" aria-label={lang(locale, 'Livraison', 'التوصيل', 'Delivery')}>
      <Link
        href={href('/admin/delivery', locale)}
        aria-current={current === 'couriers' ? 'page' : undefined}
      >
        {lang(locale, 'Transporteurs', 'الناقلون', 'Couriers')}
      </Link>
      <Link
        href={href('/admin/delivery/prices', locale)}
        aria-current={current === 'prices' ? 'page' : undefined}
      >
        {lang(locale, 'Grille des prix', 'جدول الأسعار', 'Price grid')}
      </Link>
    </nav>
  );
}
