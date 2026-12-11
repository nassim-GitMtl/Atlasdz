import type { StatementLine } from '@atlas/contracts';
import { intlLocale, lang, money, type Locale } from '@/lib/i18n';

const PLACES: Record<string, readonly [string, string, string]> = {
  SEARCH: ['Recherche', 'البحث', 'Search'],
  CATEGORY: ['Catégorie', 'الفئة', 'Category'],
  HOME: ['Accueil', 'الرئيسية', 'Home page'],
  SHOP: ['Boutique à la une', 'متجر مميّز', 'Featured shop'],
  PRODUCT: ['Produits similaires', 'منتجات مشابهة', 'Similar products'],
  CART: ['Panier', 'السلة', 'Cart'],
  BANNER: ['Bannière de catégorie', 'لافتة الفئة', 'Category banner'],
};

const shortDay = (date: string, locale: Locale) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(intlLocale(locale), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
/** The last day billed (the end date is exclusive). */
const lastDay = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

function label(line: StatementLine, locale: Locale, deliveredOrders: number) {
  if (line.kind === 'PLAN') return lang(locale, 'Abonnement Pro', 'اشتراك Pro', 'Pro plan');
  if (line.kind === 'COMMISSION')
    return `${lang(locale, 'Commission', 'العمولة', 'Commission')} · ${deliveredOrders} ${lang(
      locale,
      'commandes livrées',
      'طلبات مُسلَّمة',
      'delivered orders',
    )}`;
  if (line.kind === 'COURIER_FEE')
    return `${lang(
      locale,
      'Frais Atlas DZ inclus dans les livraisons encaissées',
      'رسوم Atlas DZ ضمن مبالغ التوصيل المحصلة',
      'Atlas DZ fees inside the delivery prices you collected',
    )} · ${line.days ?? 0} ${lang(locale, 'colis', 'طرود', 'parcels')}`;
  if (line.kind === 'CREDIT')
    return lang(locale, 'Crédit publicitaire déduit', 'رصيد إعلاني مخصوم', 'Ad credit applied');
  const [fr, ar, en] = PLACES[line.place ?? ''] ?? [
    line.place ?? '',
    line.place ?? '',
    line.place ?? '',
  ];
  return [lang(locale, fr, ar, en), line.title].filter(Boolean).join(' · ');
}

function detail(line: StatementLine, locale: Locale) {
  const parts: string[] = [];
  if (line.startsOn && line.endsOn)
    parts.push(`${shortDay(line.startsOn, locale)} → ${shortDay(lastDay(line.endsOn), locale)}`);
  if (line.days !== null && line.kind !== 'COURIER_FEE')
    parts.push(`${line.days} ${lang(locale, 'j', 'يوم', 'd')}`);
  if (line.unitMinor !== null && line.kind === 'PROMOTION')
    parts.push(
      line.amountMinor === 0
        ? lang(locale, 'offert', 'مجاني', 'free')
        : `× ${money(line.unitMinor, locale)} / ${lang(locale, 'jour', 'يوم', 'day')}`,
    );
  if (line.unitMinor !== null && line.kind === 'PLAN')
    parts.push(`${money(line.unitMinor, locale)} / ${lang(locale, 'mois', 'شهر', 'month')}`);
  return parts.join(' · ');
}

/** A bill's lines (billing by days, approved 2026-12-10): item, dates and days, amount. */
export function BillLines({
  lines,
  locale,
  deliveredOrders,
  totalMinor,
  totalLabel,
}: {
  readonly lines: readonly StatementLine[];
  readonly locale: Locale;
  readonly deliveredOrders: number;
  readonly totalMinor: number;
  readonly totalLabel: string;
}) {
  return (
    <div className="table-scroll">
      <table className="data-table bill__table">
        <tbody>
          {lines.length === 0 && (
            <tr>
              <td colSpan={3} className="muted">
                {lang(locale, 'Rien à facturer.', 'لا شيء للفوترة.', 'Nothing to bill.')}
              </td>
            </tr>
          )}
          {lines.map((line, index) => (
            <tr key={`${line.kind}-${index}`}>
              <td>{label(line, locale, deliveredOrders)}</td>
              <td className="muted">{detail(line, locale)}</td>
              <td className="num strong">{money(line.amountMinor, locale)}</td>
            </tr>
          ))}
          <tr className="bill__total">
            <td>{totalLabel}</td>
            <td />
            <td className="num">{money(totalMinor, locale)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
