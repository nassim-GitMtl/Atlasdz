import Link from 'next/link';
import { href, lang, type Locale } from '@/lib/i18n';

/** Admin > Revenus: bills and promotions, reports, places and calendar. */
export function RevenueTabs({
  locale,
  current,
}: {
  readonly locale: Locale;
  readonly current: 'bills' | 'reports' | 'places';
}) {
  const tabs = [
    {
      key: 'bills',
      path: '/admin/revenue',
      label: lang(
        locale,
        'Relevés et mises en avant',
        'الكشوف والإبراز',
        'Statements and promotions',
      ),
    },
    {
      key: 'reports',
      path: '/admin/revenue/reports',
      label: lang(locale, 'Rapports', 'التقارير', 'Reports'),
    },
    {
      key: 'places',
      path: '/admin/revenue/places',
      label: lang(locale, 'Places et calendrier', 'المواضع والتقويم', 'Places and calendar'),
    },
  ] as const;
  return (
    <nav
      className="category-chips revenue-tabs"
      aria-label={lang(locale, 'Revenus', 'الإيرادات', 'Revenue')}
    >
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={href(t.path, locale)}
          className={t.key === current ? 'is-selected' : ''}
          aria-current={t.key === current ? 'page' : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
