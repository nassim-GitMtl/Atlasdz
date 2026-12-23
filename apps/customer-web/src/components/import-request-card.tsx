import { AirplaneTilt } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { getImportShop } from '@/lib/catalog-api';
import { lang, localizedHref, type Locale } from '@/lib/i18n';

/**
 * « On peut l'importer pour vous » (owner, 2026-12-23, canvas MyLWzqzJw6Xp7tYZ67z2hH): under
 * every search, on an empty one and on the home page. What was searched starts the request.
 * Hidden when no shop receives requests.
 */
export async function ImportRequestCard({
  locale,
  query,
}: {
  readonly locale: Locale;
  readonly query?: string | undefined;
}) {
  const shop = await getImportShop();
  if (!shop) return null;
  const asked = query?.trim() ?? '';
  return (
    <aside className="import-request-card">
      <span className="import-request-card__icon" aria-hidden="true">
        <AirplaneTilt size={28} />
      </span>
      <div>
        <h2>
          {lang(
            locale,
            'On peut l’importer pour vous',
            'يمكننا استيراده لك',
            'We can import it for you',
          )}
        </h2>
        <p>
          {lang(
            locale,
            `Dites-nous ce que vous cherchez : ${shop.name} vous envoie un prix et un délai. Gratuit et sans engagement.`,
            `أخبرنا بما تبحث عنه: يرسل لك ${shop.name} السعر والمدة. مجانًا ودون التزام.`,
            `Tell us what you are looking for: ${shop.name} sends you a price and a delay. Free, no commitment.`,
          )}
        </p>
      </div>
      <Link
        className="button button--primary"
        href={localizedHref('/import-request', locale, asked ? { q: asked } : {})}
      >
        {asked
          ? lang(locale, 'Demander ce produit', 'اطلب هذا المنتج', 'Request this product')
          : lang(locale, 'Demander un produit', 'اطلب منتجًا', 'Request a product')}
      </Link>
    </aside>
  );
}
