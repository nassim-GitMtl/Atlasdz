import { redirect } from 'next/navigation';
import { CreateCouponForm, ToggleCouponForm } from '@/components/coupon-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listCoupons } from '@/lib/api';
import { href, lang, localeFrom, money, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';

/** The shop's discount codes: buyers type them at checkout; the shop pays the discount. */
export default async function Coupons({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await listCoupons(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  return (
    <Shell locale={locale} currentPath="/coupons" signedIn>
      <div className="page-heading">
        <div>
          <h1>{lang(locale, 'Codes promo', 'رموز التخفيض', 'Discount codes')}</h1>
          <p>
            {lang(
              locale,
              'Un code retire un pourcentage du montant de vos articles dans une commande (hors livraison). La réduction est à votre charge et figure sur la commande.',
              'يخصم الرمز نسبة من مبلغ منتجاتك في الطلب (دون التوصيل). التخفيض على حسابك ويظهر في الطلب.',
              'A code takes a percentage off your items in an order (not delivery). You fund the discount; it is shown on the order.',
            )}
          </p>
        </div>
      </div>
      {result.items ? (
        <>
          {result.items.length === 0 ? (
            <p className="notice">
              {lang(locale, 'Aucun code pour l’instant.', 'لا توجد رموز بعد.', 'No codes yet.')}
            </p>
          ) : (
            <ul className="plain-list panel-list">
              {result.items.map((coupon) => (
                <li key={coupon.id}>
                  <span>
                    <strong dir="ltr">{coupon.code}</strong> — −{coupon.percentOff} %
                    <small>
                      {coupon.active
                        ? lang(locale, 'Actif', 'مفعّل', 'Active')
                        : lang(locale, 'Désactivé', 'معطّل', 'Disabled')}
                      {' · '}
                      {lang(locale, 'utilisé', 'استُعمل', 'used')} {coupon.usedCount}
                      {coupon.maxUses ? ` / ${coupon.maxUses}` : ''}
                      {coupon.minSubtotalMinor > 0
                        ? ` · ${lang(locale, 'dès', 'ابتداءً من', 'from')} ${money(coupon.minSubtotalMinor, locale)}`
                        : ''}
                      {coupon.endsAt
                        ? ` · ${lang(locale, 'jusqu’au', 'حتى', 'until')} ${orderDate(coupon.endsAt, locale)}`
                        : ''}
                    </small>
                  </span>
                  <ToggleCouponForm
                    couponId={coupon.id}
                    code={coupon.code}
                    active={coupon.active}
                    locale={locale}
                  />
                </li>
              ))}
            </ul>
          )}
          <section className="holiday-panel" aria-labelledby="coupon-title">
            <h2 id="coupon-title">{lang(locale, 'Nouveau code', 'رمز جديد', 'New code')}</h2>
            <CreateCouponForm locale={locale} />
          </section>
        </>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/coupons" />
      )}
    </Shell>
  );
}
