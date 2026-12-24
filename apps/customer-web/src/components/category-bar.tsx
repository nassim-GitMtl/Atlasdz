import {
  Airplane,
  Baby,
  Barbell,
  Books,
  Car,
  CaretDown,
  Diamond,
  DeviceMobile,
  FirstAid,
  ForkKnife,
  Handbag,
  House,
  List,
  Palette,
  Sparkle,
  SquaresFour,
  Tag,
  TShirt,
} from '@phosphor-icons/react/dist/ssr';

type Icon = typeof Tag;
import Link from 'next/link';
import { CategoryMenu } from '@/components/category-menu';
import { getCategories } from '@/lib/catalog-api';
import { lang, localizedHref, text, type Locale } from '@/lib/i18n';

/** An icon from the category's address (French or English words); a tag otherwise. */
const ICONS: readonly [RegExp, Icon][] = [
  [/bijou|montre|jewel|watch/, Diamond],
  [/sac|chaussure|bag|shoe/, Handbag],
  [/^mode/, TShirt],
  [/maison|home|meuble|deco/, House],
  [/cuisine|kitchen|alimentation|food|epicerie/, ForkKnife],
  [/electron|telephon|phone|informatique|tech/, DeviceMobile],
  [/beaute|beauty|soin|cosmet|parfum/, Sparkle],
  [/enfant|jouet|bebe|kid|toy|baby/, Baby],
  [/librair|livre|book|papeter/, Books],
  [/artisan|craft|art/, Palette],
  [/mode|vetement|fashion|cloth|chaussure/, TShirt],
  [/sport|fitness/, Barbell],
  [/auto|moto|voiture|car/, Car],
  [/sante|health|pharma/, FirstAid],
];
export const categoryIcon = (slug: string): Icon =>
  ICONS.find(([test]) => test.test(slug))?.[1] ?? Tag;

/** Pastel squares, each icon at least 4.5:1 on its own; the app's colours. */
const TINTS = [
  { background: '#f3e8ff', color: '#7e3bb5' },
  { background: '#dcf5ee', color: '#0b6b57' },
  { background: '#ffefd6', color: '#8a4b00' },
  { background: '#e3ebff', color: '#1e40c8' },
  { background: '#ffe4e6', color: '#b3122c' },
  { background: '#e3f2fa', color: '#13698f' },
] as const;

/**
 * The app's coloured squares under the header (owner, 2026-12-24): all categories, the deals,
 * the imports, then the categories with the most products.
 */
export async function CategoryTiles({
  locale,
  pathname,
  imports,
}: {
  readonly locale: Locale;
  readonly pathname: string;
  /** The page shows the imports: their square is marked. */
  readonly imports: boolean;
}) {
  const categories = await getCategories().catch(() => []);
  const busiest = [...categories]
    .filter((category) => category.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, 10);
  const tiles = [
    {
      key: 'all',
      href: localizedHref('/categories', locale),
      label: lang(locale, 'Toutes', 'الكل', 'All'),
      Icon: SquaresFour,
      tint: { background: '#0e1730', color: '#fff' },
      on: false,
    },
    {
      key: 'deals',
      href: localizedHref('/promotions', locale),
      label: lang(locale, 'Promos', 'عروض', 'Deals'),
      Icon: Tag,
      tint: { background: '#ffe4e6', color: '#b3122c' },
      on: false,
    },
    {
      key: 'import',
      href: localizedHref('/search', locale, { import: '1' }),
      label: lang(locale, 'Importation', 'استيراد', 'Import'),
      Icon: Airplane,
      tint: { background: '#dfe6fb', color: '#0e1730' },
      on: imports,
    },
    ...busiest.map((category, at) => ({
      key: category.slug,
      href: localizedHref(`/category/${category.slug}`, locale),
      label: text(category.title, locale),
      Icon: categoryIcon(category.slug),
      tint: TINTS[at % TINTS.length] ?? TINTS[0],
      on: pathname === `/category/${category.slug}`,
    })),
  ];
  return (
    <nav
      className="category-tiles"
      aria-label={lang(locale, 'Catégories populaires', 'الفئات الشائعة', 'Popular categories')}
    >
      {tiles.map(({ key, href, label, Icon, tint, on }) => (
        <Link key={key} href={href} aria-current={on ? 'page' : undefined}>
          <span aria-hidden="true" style={tint}>
            <Icon size={26} weight={key === 'deals' || key === 'import' ? 'fill' : 'regular'} />
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The bar of the header on a computer (approved 2026-12-10): « Toutes les catégories » opens
 * every category with its icon and number of products.
 */
export async function CategoryBar({
  locale,
  pathname,
}: {
  readonly locale: Locale;
  readonly pathname: string;
}) {
  const categories = await getCategories().catch(() => []);
  const alphabetical = [...categories].sort((a, b) =>
    text(a.title, locale).localeCompare(text(b.title, locale), locale),
  );
  const count = (n: number) =>
    n === 1
      ? lang(locale, '1 produit', 'منتج واحد', '1 product')
      : `${n} ${lang(locale, 'produits', 'منتجات', 'products')}`;
  return (
    <div className="category-bar">
      <CategoryMenu
        summary={
          <>
            <List aria-hidden="true" size={18} />
            <span className="category-menu__label">
              {lang(locale, 'Toutes les catégories', 'كل الفئات', 'All categories')}
            </span>
            <CaretDown aria-hidden="true" size={14} className="category-menu__caret" />
          </>
        }
      >
        <ul className="category-menu__grid">
          {alphabetical.map((category) => {
            const CategoryIcon = categoryIcon(category.slug);
            const href = `/category/${category.slug}`;
            return (
              <li key={category.slug}>
                <Link
                  href={localizedHref(href, locale)}
                  aria-current={pathname === href ? 'page' : undefined}
                >
                  <span className="category-menu__icon" aria-hidden="true">
                    <CategoryIcon size={22} weight="duotone" />
                  </span>
                  <span className="category-menu__name">{text(category.title, locale)}</span>
                  <span className="category-menu__count">{count(category.productCount)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <Link className="category-menu__all" href={localizedHref('/search', locale)}>
          <SquaresFour aria-hidden="true" size={18} />
          {lang(locale, 'Tout le catalogue', 'كل الكتالوج', 'The whole catalogue')}
          <span aria-hidden="true">→</span>
        </Link>
      </CategoryMenu>
      {/* Every running promotion and the imports, on every page (owner, 2026-12-23). */}
      <nav
        className="category-links"
        aria-label={lang(locale, 'À la une', 'أبرز الأقسام', 'Highlights')}
      >
        <Link href={localizedHref('/promotions', locale)}>
          <Tag aria-hidden="true" size={18} weight="fill" />
          {lang(locale, 'Promos', 'عروض', 'Deals')}
        </Link>
        <Link href={localizedHref('/search', locale, { import: '1' })}>
          <Airplane aria-hidden="true" size={18} weight="fill" />
          {lang(locale, 'Importation', 'استيراد', 'Import')}
        </Link>
      </nav>
    </div>
  );
}
