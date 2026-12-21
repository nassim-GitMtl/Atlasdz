import Link from 'next/link';
import { getImportShop } from '@/lib/catalog-api';
import { lang, localizedHref, type Locale } from '@/lib/i18n';

/**
 * « Vous ne trouvez pas votre produit ? » (owner, 2026-12-21): asks the owner's import shop to
 * import something not listed. Hidden when no shop receives requests.
 */
export async function ImportRequestCard({ locale }: { readonly locale: Locale }) {
  const shop = await getImportShop();
  if (!shop) return null;
  return (
    <aside className="import-request-card">
      <span className="import-request-card__icon" aria-hidden="true">
        📦
      </span>
      <div>
        <h2>
          {lang(
            locale,
            'Vous ne trouvez pas votre produit ?',
            'لم تجد منتجك؟',
            'Can’t find your product?',
          )}
        </h2>
        <p>
          {lang(
            locale,
            'Envoyez un lien ou une description : on vous répond avec un prix et un délai.',
            'أرسل رابطًا أو وصفًا: نرد عليك بالسعر والمدة.',
            'Send a link or a description: we answer with a price and a delay.',
          )}
        </p>
      </div>
      <Link className="button button--primary" href={localizedHref('/import-request', locale)}>
        {lang(locale, 'Demander une importation', 'اطلب استيراد منتج', 'Request an import')}
      </Link>
    </aside>
  );
}
