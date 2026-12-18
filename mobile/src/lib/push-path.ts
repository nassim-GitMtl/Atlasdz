/** The only screens a notification may open: an order (buyer), a seller order, a product, the cart, the admin home. */
export function notificationPath(data: unknown): string | null {
  const path =
    typeof data === 'object' && data !== null ? (data as { path?: unknown }).path : undefined;
  // The cart, for a cart reminder (owner, 2026-12-18).
  if (path === '/admin-home' || path === '/cart') return path;
  // A product: back in stock, or new at a followed shop (owner, 2026-12-18).
  if (typeof path === 'string' && /^\/product\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)) return path;
  return typeof path === 'string' &&
    /^\/(seller\/order|order)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      path,
    )
    ? path
    : null;
}
