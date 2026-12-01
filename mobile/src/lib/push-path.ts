/** The only screens a notification may open: an order (buyer) or a seller order. */
export function notificationPath(data: unknown): string | null {
  const path =
    typeof data === 'object' && data !== null ? (data as { path?: unknown }).path : undefined;
  return typeof path === 'string' &&
    /^\/(seller\/order|order)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      path,
    )
    ? path
    : null;
}
