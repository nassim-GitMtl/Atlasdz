import { lang, type Locale } from './i18n';

/** Why the office is not offered: a parcel per shop, and these only bring it home here. */
export function noOfficeNote(names: readonly string[], locale: Locale): string | null {
  if (names.length === 0) return null;
  const shops = names.join(', ');
  return lang(
    locale,
    `Retrait au bureau indisponible ici : ${shops} ${names.length > 1 ? 'livrent' : 'livre'} seulement à domicile.`,
    `الاستلام من المكتب غير متاح هنا: ${shops} يوصل إلى المنزل فقط.`,
    `Office pickup is not available here: ${shops} only ${names.length > 1 ? 'deliver' : 'delivers'} to the home.`,
  );
}
