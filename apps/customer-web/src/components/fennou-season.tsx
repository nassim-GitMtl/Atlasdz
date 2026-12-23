import { activeSeason, type SeasonId } from '@/lib/fennou';
import { FENNOU_CONFIG } from '@/lib/fennou-config';
import { lang, type Locale } from '@/lib/i18n';

import { Fennou } from './fennou';

const GREETING: Record<SeasonId, readonly [string, string, string]> = {
  ramadan: ['Ramadan Karim', 'رمضان كريم', 'Ramadan Kareem'],
  eid: ['Aïd Moubarak', 'عيد مبارك', 'Eid Mubarak'],
  'independence-day': [
    'Bonne fête de l’Indépendance',
    'عيد استقلال سعيد',
    'Happy Independence Day',
  ],
  'match-day': ['Allez les Verts !', 'بالتوفيق للخضر!', 'Go Algeria!'],
};

/**
 * The seasonal Fennou, only on the days set in public/fennou/config.json (Algiers time).
 * Nothing at all on other days: the standard Fennou is never shown here.
 */
export function FennouSeason({
  locale,
  now = new Date(),
}: {
  readonly locale: Locale;
  readonly now?: Date;
}) {
  const season = activeSeason(FENNOU_CONFIG, now);
  if (!season) return null;
  const [fr, ar, en] = GREETING[season];
  return (
    <p className="fennou-season" role="note">
      <Fennou variant={season} size={56} />
      <span>{lang(locale, fr, ar, en)}</span>
    </p>
  );
}
