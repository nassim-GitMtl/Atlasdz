import type { Metadata } from 'next';
import { lang, resolveLocale, type Locale, type SearchParams } from './i18n';

/** Title, canonical and fr/ar/en alternates for a fixed page (home, categories, legal…). */
export function pageMetadata(
  path: string,
  locale: Locale,
  title: readonly [fr: string, ar: string, en: string] | null,
  extra: Metadata = {},
): Metadata {
  const suffix = path.includes('?') ? '&' : '?';
  return {
    ...(title ? { title: lang(locale, ...title) } : {}),
    alternates: {
      canonical: locale === 'fr' ? path : `${path}${suffix}lang=${locale}`,
      languages: { fr: path, ar: `${path}${suffix}lang=ar`, en: `${path}${suffix}lang=en` },
    },
    ...extra,
  };
}

export async function localeOf(searchParams: Promise<SearchParams>): Promise<Locale> {
  return resolveLocale((await searchParams).lang);
}
