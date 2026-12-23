import {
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
import { CategoryChips, CategoryMenu } from '@/components/category-menu';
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

/**
 * The categories bar (approved 2026-12-10): « Toutes les catégories » opens every category with
 * its icon and number of products; beside it, chips for the busiest categories (scrolled with
 * arrows), the current one highlighted.
 */
export async function CategoryBar({
  locale,
  pathname,
}: {
  readonly locale: Locale;
  readonly pathname: string;
}) {
  const categories = await getCategories().catch(() => []);
  const busiest = [...categories]
    .filter((category) => category.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, 10);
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
      <CategoryChips
        label={lang(locale, 'Catégories populaires', 'الفئات الشائعة', 'Popular categories')}
        previous={lang(locale, 'Catégories précédentes', 'الفئات السابقة', 'Previous categories')}
        next={lang(locale, 'Catégories suivantes', 'الفئات التالية', 'Next categories')}
      >
        {/* Every running promotion, first (owner, 2026-12-23, canvas QMz1gBAU1oMFZ5rHyQ6cPY). */}
        <Link
          className="category-chip category-chip--promo"
          href={localizedHref('/search', locale, { promo: '1' })}
        >
          <span className="category-chip__flag">{lang(locale, 'PROMOS', 'عروض', 'DEALS')}</span>
          {lang(locale, 'Toutes les promotions', 'كل العروض', 'All deals')}
        </Link>
        {/* Imports to order, first and always visible (owner, 2026-12-21). */}
        <Link className="category-chip" href={localizedHref('/search', locale, { import: '1' })}>
          <span aria-hidden="true">✈️</span>
          {lang(locale, 'Import sur commande', 'استيراد حسب الطلب', 'Import to order')}
        </Link>
        {busiest.map((category) => {
          const CategoryIcon = categoryIcon(category.slug);
          const href = `/category/${category.slug}`;
          return (
            <Link
              key={category.slug}
              className="category-chip"
              href={localizedHref(href, locale)}
              aria-current={pathname === href ? 'page' : undefined}
            >
              <CategoryIcon aria-hidden="true" size={18} />
              {text(category.title, locale)}
            </Link>
          );
        })}
      </CategoryChips>
    </div>
  );
}
