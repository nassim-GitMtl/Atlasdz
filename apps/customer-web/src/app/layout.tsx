import { resolveLocale } from '@/lib/i18n';
import '@fontsource-variable/manrope/index.css';
import '@fontsource-variable/noto-sans-arabic/index.css';
import './globals.css';
import './redesign.css';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { AdsConsentBanner } from '@/components/ads-consent';
import { AppBanner } from '@/components/app-banner';
import { appLinksConfig } from '@/lib/app-links';
import { ADS_COOKIE, adsConfigured, marketingConfig, pixelLoaders } from '@/lib/marketing';

import { ServiceWorker } from '@/components/pwa';
import { SpeedReporter } from '@/components/speed-reporter';
import { HiddenProvider } from '@/components/hidden-context';
import { customerToken } from '@/lib/cart-api';
import { getHiddenContent } from '@/lib/cart-client';
import { pilotCheckoutEnabled } from '@/lib/customer-security';
import { DEFAULT_SHARE_IMAGE } from '@/lib/share-meta';

/** Search engines may index the shop only once real orders are open (ATLAS_LIVE_CHECKOUT). */
export function generateMetadata(): Metadata {
  const origin = process.env['CUSTOMER_WEB_ORIGIN'];
  const live = process.env['ATLAS_LIVE_CHECKOUT'] === 'true';
  const { appStoreId } = appLinksConfig(process.env);
  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title: {
      default: 'atlas dz · Marketplace algérienne',
      template: '%s · atlas dz',
    },
    description:
      'Découvrez et comparez les offres de vendeurs algériens avec leurs prix, stocks et conditions de livraison.',
    robots: live ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      siteName: 'atlas dz',
      type: 'website',
      locale: 'fr_DZ',
      images: [DEFAULT_SHARE_IMAGE],
    },
    twitter: { card: 'summary_large_image', images: [DEFAULT_SHARE_IMAGE.url] },
    // Installable app (see app/manifest.ts): home-screen icon and full-screen on iPhone too.
    applicationName: 'atlas dz',
    appleWebApp: { capable: true, title: 'atlas dz', statusBarStyle: 'default' },
    // Safari's own « Ouvrir / Obtenir » banner once the app is on the App Store (2026-12-20).
    ...(appStoreId ? { itunes: { appId: appStoreId } } : {}),
    icons: {
      icon: [
        { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
        { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      ],
      apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  };
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { readonly children: ReactNode }) {
  const requestHeaders = await headers();
  const locale = resolveLocale(requestHeaders.get('x-atlas-locale'));
  // Marketing tools (owner, 2026-12-20): ads only after consent; statistics are cookieless.
  const marketing = marketingConfig(process.env);
  const nonce = requestHeaders.get('content-security-policy')?.match(/'nonce-([^']+)'/)?.[1];
  const adsChoice = (await cookies()).get(ADS_COOKIE)?.value;
  const appLinks = appLinksConfig(process.env);
  // Report and block: what this customer chose not to see (nothing when signed out).
  const token = await customerToken();
  const hidden = token ? await getHiddenContent(token).catch(() => null) : null;
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} suppressHydrationWarning>
      <body>
        {appLinks.playUrl && <AppBanner locale={locale} playUrl={appLinks.playUrl} />}
        {pilotCheckoutEnabled(process.env) && (
          <p className="pilot-banner" role="note">
            {locale === 'ar'
              ? 'موقع تجريبي: الطلبات للتجربة فقط، لا دفع ولا توصيل. استعمل بيانات وهمية.'
              : locale === 'en'
                ? 'Test site: orders are trials only, nothing is paid or delivered. Use made-up details.'
                : 'Site de test : les commandes sont des essais, rien n’est payé ni livré. Utilisez des coordonnées fictives.'}
          </p>
        )}
        <HiddenProvider data={hidden} signedIn={Boolean(token)}>
          {children}
        </HiddenProvider>
        {adsConfigured(marketing) && adsChoice === 'yes' && (
          <script nonce={nonce} dangerouslySetInnerHTML={{ __html: pixelLoaders(marketing) }} />
        )}
        {marketing.umamiScript && (
          <script
            defer
            nonce={nonce}
            src={marketing.umamiScript}
            data-website-id={marketing.umamiSite ?? undefined}
          />
        )}
        {adsConfigured(marketing) && adsChoice !== 'yes' && adsChoice !== 'no' && (
          <AdsConsentBanner locale={locale} />
        )}
        <ServiceWorker />
        <SpeedReporter app="SHOP" />
      </body>
    </html>
  );
}
