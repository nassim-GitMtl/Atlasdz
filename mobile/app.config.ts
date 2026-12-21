import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Build-time rules on top of app.json. A store build must point at the real shop (no
 * placeholder), and the photo picker adds no storage permission: Android's system photo picker
 * needs none, so Play's photo/video permission declaration does not apply.
 *
 * Shared shop links open the app when it is installed (owner, 2026-12-20), for the shop of
 * this build. Android checks the site's /.well-known/assetlinks.json. iOS needs the paid Apple
 * account (Associated Domains), so it is added only when APPLE_LINKS=1.
 */
const LINKED_PATHS = ['/product/', '/store/', '/orders/', '/flash'];

export default ({ config }: ConfigContext): ExpoConfig => {
  const shop = process.env.EXPO_PUBLIC_SHOP_URL ?? '';
  if (
    process.env['EAS_BUILD_PROFILE'] === 'production' &&
    (!/^https:\/\/[a-z0-9.-]+$/i.test(shop) || shop.includes('example'))
  )
    throw new Error('Store build: set EXPO_PUBLIC_SHOP_URL to the real shop address (https://…)');
  const host = /^https:\/\//.test(shop) ? new URL(shop).host : null;
  return {
    ...config,
    name: config.name ?? 'atlas dz',
    slug: config.slug ?? 'atlas-dz',
    android: {
      ...config.android,
      googleServicesFile: process.env['GOOGLE_SERVICES_JSON'] ?? config.android?.googleServicesFile,
      blockedPermissions: [
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.RECORD_AUDIO',
        // Only the development menu draws over other apps; never in the store build.
        'android.permission.SYSTEM_ALERT_WINDOW',
      ],
      ...(host
        ? {
            intentFilters: [
              {
                action: 'VIEW',
                autoVerify: true,
                data: LINKED_PATHS.map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })),
                category: ['BROWSABLE', 'DEFAULT'],
              },
            ],
          }
        : {}),
    },
    ios:
      host && process.env['APPLE_LINKS'] === '1'
        ? { ...config.ios, associatedDomains: [`applinks:${host}`] }
        : config.ios,
  };
};
