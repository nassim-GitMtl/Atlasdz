import type { CourierProvider } from '@atlas/contracts';

type Locale = 'fr' | 'ar' | 'en';
const pick = (locale: Locale, fr: string, ar: string, en: string) =>
  locale === 'ar' ? ar : locale === 'en' ? en : fr;

/** Accepts `dhd` or `dhd.ecotrack.dz` (any case) for an EcoTrack courier. */
export const ecotrackHost = (value: string): string =>
  `${value
    .trim()
    .toLowerCase()
    .replace(/\.ecotrack\.dz$/, '')}.ecotrack.dz`;

/** The carrier name written on the shipment (letters, digits, spaces, `.`, `_`, `-`). */
export const carrierName = (provider: CourierProvider, host: string | null): string =>
  provider === 'yalidine'
    ? 'Yalidine'
    : host
      ? (host.split('.')[0] ?? host).toUpperCase()
      : 'EcoTrack';

/** How a connected account is shown: EcoTrack runs several couriers, named by subdomain. */
export const courierLabel = (provider: CourierProvider, host: string | null): string =>
  provider === 'yalidine'
    ? 'Yalidine'
    : host
      ? `${carrierName(provider, host)} (EcoTrack)`
      : 'EcoTrack';

/** The seller-facing explanation of a courier refusal, or null for the generic message. */
export function courierProblem(reason: string | undefined, locale: Locale): string | null {
  switch (reason) {
    case 'COURIER_REFUSED':
      return pick(
        locale,
        'Le transporteur a refusé ces identifiants. Copiez-les à nouveau depuis votre espace transporteur.',
        'رفضت شركة التوصيل هذه البيانات. انسخها من جديد من حسابك لدى الشركة.',
        'The courier refused these credentials. Copy them again from your courier account.',
      );
    case 'COURIER_REJECTED':
      return pick(
        locale,
        'Le transporteur a refusé le colis (commune ou adresse non reconnue). Vérifiez l’adresse avec le client, ou créez le colis dans votre espace transporteur et saisissez le numéro de suivi à l’expédition.',
        'رفضت شركة التوصيل الطرد (بلدية أو عنوان غير معروف). تحقّق من العنوان مع الزبون، أو أنشئ الطرد من حسابك لدى الشركة وأدخل رقم التتبع عند الشحن.',
        'The courier refused the parcel (commune or address not recognised). Check the address with the customer, or create the parcel in your courier account and enter its tracking number when shipping.',
      );
    case 'COURIER_NOT_CONNECTED':
      return pick(
        locale,
        'Ce transporteur n’est plus relié à votre boutique (page Livraison).',
        'لم تعد شركة التوصيل هذه مربوطة بمتجرك (صفحة التوصيل).',
        'This courier is no longer connected to your shop (Delivery page).',
      );
    case 'STOP_DESK_UNAVAILABLE':
      return pick(
        locale,
        'Ce bureau n’est plus proposé par le transporteur pour la wilaya du client. Rechargez la liste.',
        'لم تعد شركة التوصيل تقترح هذا المكتب في ولاية الزبون. أعد تحميل القائمة.',
        'The courier no longer offers this office for the customer’s wilaya. Reload the list.',
      );
    case 'DESTINATION_MISSING':
      return pick(
        locale,
        'Adresse ou wilaya manquante pour le transporteur.',
        'العنوان أو الولاية ناقص لشركة التوصيل.',
        'The address or wilaya is missing for the courier.',
      );
    default:
      return null;
  }
}
