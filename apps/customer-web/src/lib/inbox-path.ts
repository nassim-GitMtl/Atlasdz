const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const SAME = [
  new RegExp(`^/(product|store)/${SLUG}$`),
  new RegExp(`^/messages/${UUID}$`),
  /^\/(cart|flash)$/,
];
const SHOP_CHAT = new RegExp(`^/messages/chat\\?thread=${UUID}$`);

/**
 * The website page an in-app notification opens (its path is the app's): a product, a shop, the
 * cart, the flash sales or an order conversation as they are; a shop chat opens the messages.
 * Anything else is refused (null).
 */
export function inboxHref(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  if (SAME.some((pattern) => pattern.test(path))) return path;
  return SHOP_CHAT.test(path) ? '/messages' : null;
}
