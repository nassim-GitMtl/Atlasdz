const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
/** Messages, a shop and the flash sales, from the in-app notifications (owner, 2026-12-18). */
const INBOX_PATHS = [
  new RegExp(`^/messages/${UUID}$`),
  // « Contactez-nous »: the Atlas team answered (owner, 2026-12-22).
  new RegExp(`^/contact/${UUID}$`),
  new RegExp(`^/messages/chat\\?thread=${UUID}$`),
  new RegExp(`^/store/${SLUG}$`),
  /^\/flash$/,
];

/**
 * The only screens a notification may open: an order (buyer), a seller order, a product, the
 * cart, a conversation, a shop, the flash sales.
 */
export function notificationPath(data: unknown): string | null {
  const path =
    typeof data === 'object' && data !== null ? (data as { path?: unknown }).path : undefined;
  // The cart, for a cart reminder (owner, 2026-12-18).
  if (path === '/cart') return path;
  if (typeof path === 'string' && INBOX_PATHS.some((pattern) => pattern.test(path))) return path;
  // A product: back in stock, or new at a followed shop (owner, 2026-12-18).
  if (typeof path === 'string' && /^\/product\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)) return path;
  return typeof path === 'string' &&
    /^\/(seller\/order|order)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      path,
    )
    ? path
    : null;
}
