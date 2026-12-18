import type { CatalogProduct } from '@atlas/contracts';
import { getProductPage } from '@/lib/catalog-api';
import { lang, text, type Locale } from '@/lib/i18n';
import type { Wishlist } from '@/lib/wishlists-api';
import { ProductGrid } from './product-card';
import { CopyFavorites, ListEditor } from './wishlist-forms';

/** The products of the given slugs still on sale, in the given order (one catalogue query). */
export async function productsFor(slugs: readonly string[]): Promise<CatalogProduct[]> {
  const wanted = [...new Set(slugs)].slice(0, 60);
  if (wanted.length === 0) return [];
  const { items } = await getProductPage({ slugs: wanted, limit: 60 }).catch(() => ({
    items: [] as CatalogProduct[],
  }));
  return wanted.flatMap((slug) => items.filter((item) => item.slug === slug));
}

/** The client's lists on the account (owner, 2026-12-18), each with its products. */
export async function AccountLists({
  lists,
  locale,
}: {
  readonly lists: readonly Wishlist[];
  readonly locale: Locale;
}) {
  const products = await productsFor(lists.flatMap((list) => list.slugs));
  const titles = Object.fromEntries(
    products.map((product) => [product.slug, text(product.title, locale)]),
  );
  const origin = process.env['CUSTOMER_WEB_ORIGIN'] ?? '';
  return (
    <section aria-labelledby="lists-title" className="account-lists">
      <h2 id="lists-title">{lang(locale, 'Mes listes', 'قوائمي', 'My lists')}</h2>
      <CopyFavorites lists={lists} locale={locale} />
      {lists.length === 0 ? (
        <p className="muted">
          {lang(
            locale,
            'Aucune liste. Créez-en une depuis un produit avec « Ajouter à une liste ».',
            'لا توجد قوائم. أنشئ واحدة من صفحة منتج عبر « أضف إلى قائمة ».',
            'No lists yet. Create one from a product with « Add to a list ».',
          )}
        </p>
      ) : (
        lists.map((list) => {
          const items = list.slugs.flatMap((slug) => products.filter((p) => p.slug === slug));
          return (
            <article key={list.id} className="account-list">
              <h3>
                {list.name}{' '}
                <span className="muted">
                  ({list.slugs.length})
                  {list.shareToken ? ` · ${lang(locale, 'partagée', 'مشتركة', 'shared')}` : ''}
                </span>
              </h3>
              {items.length > 0 ? (
                <ProductGrid products={items} locale={locale} />
              ) : (
                <p className="muted">
                  {lang(locale, 'Liste vide.', 'القائمة فارغة.', 'This list is empty.')}
                </p>
              )}
              <ListEditor
                list={list}
                titles={titles}
                shareUrl={list.shareToken ? `${origin}/l/${list.shareToken}` : null}
                locale={locale}
              />
            </article>
          );
        })
      )}
    </section>
  );
}
