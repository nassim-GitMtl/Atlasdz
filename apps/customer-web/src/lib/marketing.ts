/**
 * Marketing tools (owner, 2026-12-20). Each one stays off until its id is set on the server:
 * - Meta and TikTok pixels load only after the visitor accepts them (cookie `atlas_ads`);
 * - Umami statistics are cookieless and keep no personal data, so they need no banner.
 */
export interface MarketingConfig {
  readonly metaPixel: string | null;
  readonly tiktokPixel: string | null;
  readonly umamiScript: string | null;
  readonly umamiSite: string | null;
}

export const ADS_COOKIE = 'atlas_ads';

const matching = (value: string | undefined, pattern: RegExp) =>
  value !== undefined && pattern.test(value.trim()) ? value.trim() : null;

/** An https script address, or null. */
const httpsUrl = (value: string | undefined) => {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

export function marketingConfig(env: Record<string, string | undefined>): MarketingConfig {
  const umamiScript = httpsUrl(env['UMAMI_SCRIPT_URL']);
  const umamiSite = matching(env['UMAMI_WEBSITE_ID'], /^[0-9a-f-]{36}$/i);
  return {
    metaPixel: matching(env['META_PIXEL_ID'], /^\d{6,20}$/),
    tiktokPixel: matching(env['TIKTOK_PIXEL_ID'], /^[A-Z0-9]{8,32}$/),
    umamiScript: umamiScript && umamiSite ? umamiScript : null,
    umamiSite: umamiScript && umamiSite ? umamiSite : null,
  };
}

export const adsConfigured = (config: MarketingConfig) =>
  config.metaPixel !== null || config.tiktokPixel !== null;

/** Extra origins the page policy allows for the tools that are switched on. */
export function marketingSources(config: MarketingConfig): {
  readonly connect: readonly string[];
  readonly img: readonly string[];
} {
  const connect: string[] = [];
  const img: string[] = [];
  if (config.metaPixel) {
    connect.push('https://www.facebook.com', 'https://connect.facebook.net');
    img.push('https://www.facebook.com');
  }
  if (config.tiktokPixel) {
    connect.push('https://analytics.tiktok.com', 'https://analytics-ipv6.tiktokw.us');
    img.push('https://analytics.tiktok.com');
  }
  if (config.umamiScript) connect.push(new URL(config.umamiScript).origin);
  return { connect, img };
}

/** Meta's and TikTok's standard loaders, with the pixel id (digits/letters only, checked above). */
export function pixelLoaders(config: MarketingConfig): string {
  const parts: string[] = [];
  if (config.metaPixel)
    parts.push(
      `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${config.metaPixel}');fbq('track','PageView');`,
    );
  if (config.tiktokPixel)
    parts.push(
      `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${config.tiktokPixel}');ttq.page();}(window,document,'ttq');`,
    );
  return parts.join('\n');
}

type Tracker = ((...args: unknown[]) => void) | undefined;
interface MarketingWindow {
  fbq?: Tracker;
  ttq?: { track?: (...args: unknown[]) => void };
  umami?: { track?: (name: string, data?: Record<string, unknown>) => void };
}

/** One shopping event to every tool that is loaded (nothing happens for the others). */
export function trackEvent(
  event: 'ViewContent' | 'AddToCart' | 'Purchase',
  data: { readonly id: string; readonly valueMinor: number },
): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as MarketingWindow;
  const value = Math.round(data.valueMinor) / 100;
  const tiktok = {
    ViewContent: 'ViewContent',
    AddToCart: 'AddToCart',
    Purchase: 'CompletePayment',
  };
  try {
    w.fbq?.(
      'track',
      event,
      { value, currency: 'DZD', content_ids: [data.id], content_type: 'product' },
      { eventID: `${event}-${data.id}` },
    );
    w.ttq?.track?.(tiktok[event], {
      value,
      currency: 'DZD',
      contents: [{ content_id: data.id }],
      event_id: `${event}-${data.id}`,
    });
    w.umami?.track?.(event, { value });
  } catch {
    // Measuring must never break the shop.
  }
}
