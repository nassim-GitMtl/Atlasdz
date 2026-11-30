import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Build-time rules on top of app.json. A store build must point at the real shop (no
 * placeholder), and the photo picker adds no storage permission: Android's system photo picker
 * needs none, so Play's photo/video permission declaration does not apply.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const shop = process.env['EXPO_PUBLIC_SHOP_URL'] ?? '';
  if (
    process.env['EAS_BUILD_PROFILE'] === 'production' &&
    (!/^https:\/\/[a-z0-9.-]+$/i.test(shop) || shop.includes('example'))
  )
    throw new Error('Store build: set EXPO_PUBLIC_SHOP_URL to the real shop address (https://…)');
  return {
    ...config,
    name: config.name ?? 'atlas dz',
    slug: config.slug ?? 'atlas-dz',
    android: {
      ...config.android,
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
    },
  };
};
