/**
 * A shop link opened in the app (owner, 2026-12-20): the website's address becomes the app's
 * screen. The site's « /orders/… » is the app's « /order/… »; the language and tracking
 * parameters of shared links are dropped. Other paths (the app's own) pass unchanged.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path, 'https://shop.invalid');
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return path;
    const route = url.pathname.replace(/\/+$/, '');
    const match = /^\/(product|store|orders)\/([A-Za-z0-9-]{1,120})$/.exec(route);
    if (match) return `/${match[1] === 'orders' ? 'order' : match[1]}/${match[2]}`;
    if (route === '/flash') return '/flash';
    return path;
  } catch {
    return path;
  }
}
