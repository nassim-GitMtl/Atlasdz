/** Link previews (WhatsApp, Facebook, X): image and texts for a shared page. */

const MEDIA =
  /^\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(?:jpg|png|webp)$/;

/** The default card for pages without their own photo (the store graphic, 1024×500). */
export const DEFAULT_SHARE_IMAGE = { url: '/og-default.png', width: 1024, height: 500 } as const;

/**
 * A seller photo or logo as its JPEG copy (`-share.jpg`), a PNG/JPEG asset as is; anything
 * previews cannot show (SVG placeholder, WebP/AVIF assets) gets the default card.
 */
export function shareImage(imageUrl: string | null | undefined): { url: string } {
  const id = MEDIA.exec(imageUrl ?? '')?.[1];
  if (id) return { url: `/media/${id}-share.jpg` };
  if (imageUrl && /^\/assets\/[a-zA-Z0-9_-]+\.(?:png|jpe?g)$/.test(imageUrl))
    return { url: imageUrl };
  return DEFAULT_SHARE_IMAGE;
}

export const shareLocale = (locale: 'fr' | 'ar' | 'en') =>
  locale === 'ar' ? 'ar_DZ' : locale === 'en' ? 'en_GB' : 'fr_DZ';

/**
 * The preview line for a product: its lowest current price, who sells it and how it is paid.
 * Only facts from the page (no stock, delay or discount claims).
 */
export function productShareLine(
  locale: 'fr' | 'ar' | 'en',
  price: string,
  sellers: readonly string[],
): string {
  const one = sellers.length === 1 ? sellers[0] : null;
  if (locale === 'ar')
    return `${sellers.length > 1 ? 'ابتداءً من ' : ''}${price} · ${one ? `يبيعه ${one}` : `${sellers.length} بائعين`} · الدفع عند الاستلام`;
  if (locale === 'en')
    return `${sellers.length > 1 ? 'From ' : ''}${price} · ${one ? `Sold by ${one}` : `${sellers.length} sellers`} · Cash on delivery`;
  return `${sellers.length > 1 ? 'À partir de ' : ''}${price} · ${one ? `Vendu par ${one}` : `${sellers.length} vendeurs`} · Paiement à la livraison`;
}

/** The address a page is shared at: its canonical path, with the reader's language kept. */
export const sharePath = (path: string, locale: 'fr' | 'ar' | 'en') =>
  locale === 'fr' ? path : `${path}?lang=${locale}`;

/** WhatsApp and Facebook share links for an absolute page address. */
export function shareTargets(url: string, title: string) {
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  };
}
