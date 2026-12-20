/**
 * Links that open the app (owner, 2026-12-20). Each part stays off until its value is set:
 * - ANDROID_CERT_SHA256: the app's signing fingerprints (comma-separated; Play's key once
 *   published) → /.well-known/assetlinks.json;
 * - APPLE_APP_ID (TEAMID.dz.atlasdz.app, paid Apple account) → apple-app-site-association;
 * - PLAY_STORE_URL / APP_STORE_ID: the « Ouvrir dans l'app » banner (Android) and Safari's own
 *   banner (iPhone), only once the app is published.
 */
export const ANDROID_PACKAGE = 'dz.atlasdz.app';
export const LINKED_PATHS = ['/product/*', '/store/*', '/orders/*', '/flash'] as const;

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function appLinksConfig(env: Record<string, string | undefined>) {
  const fingerprints = (env['ANDROID_CERT_SHA256'] ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => FINGERPRINT.test(value));
  const appleAppId = /^[A-Z0-9]{10}\.dz\.atlasdz\.app$/.test(env['APPLE_APP_ID'] ?? '')
    ? (env['APPLE_APP_ID'] as string)
    : null;
  const playUrl = (() => {
    try {
      const url = new URL(env['PLAY_STORE_URL'] ?? '');
      return url.protocol === 'https:' && url.host === 'play.google.com' ? url.toString() : null;
    } catch {
      return null;
    }
  })();
  const appStoreId = /^\d{6,12}$/.test(env['APP_STORE_ID'] ?? '') ? env['APP_STORE_ID'] : null;
  return { fingerprints, appleAppId, playUrl, appStoreId: appStoreId ?? null };
}
