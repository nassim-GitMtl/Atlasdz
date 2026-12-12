import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteChrome } from '@/components/site-chrome';
import { formatMoney } from '@/lib/catalog-view';
import { getConfirmation } from '@/lib/confirmation-api';
import { lang, localizedHref, type SearchParams, resolveLocale } from '@/lib/i18n';
import { liveCheckoutEnabled, orderDate, orderText } from '@/lib/orders-copy';
import { answerConfirmationAction } from './actions';

// The link is a credential: never indexed, never sent on as a referrer.
export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

export default async function ConfirmOrder({
  params,
  searchParams,
}: {
  readonly params: Promise<{ ref: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { ref } = await params;
  const locale = resolveLocale((await searchParams).lang);
  const view = await getConfirmation(decodeURIComponent(ref)).catch(() => 'unavailable' as const);
  return (
    <SiteChrome locale={locale} pathname="/c" searchParams={{ lang: locale }}>
      <section className="page-container auth-page">
        <div className="cart-empty">
          <h1>{lang(locale, 'Votre commande', 'طلبك', 'Your order')}</h1>
          {view === 'unavailable' ? (
            <p role="alert">
              {lang(
                locale,
                'Service momentanément indisponible. Réessayez dans quelques instants.',
                'الخدمة غير متاحة مؤقتًا. أعد المحاولة بعد قليل.',
                'Service briefly unavailable. Try again in a moment.',
              )}
            </p>
          ) : view === null ? (
            <p role="alert">
              {lang(
                locale,
                'Ce lien n’est pas valable ou a expiré. Vous pouvez suivre vos commandes depuis votre compte.',
                'هذا الرابط غير صالح أو انتهت صلاحيته. يمكنك متابعة طلباتك من حسابك.',
                'This link is not valid or has expired. You can follow your orders from your account.',
              )}{' '}
              <Link href={localizedHref('/orders', locale)}>→</Link>
            </p>
          ) : (
            <>
              <p>
                {lang(locale, 'Commande du', 'طلب بتاريخ', 'Order of')}{' '}
                <time dateTime={view.placedAt}>{orderDate(view.placedAt, locale)}</time> ·{' '}
                <bdi>{formatMoney(view.totalMinor, locale)}</bdi>{' '}
                {lang(
                  locale,
                  '(paiement à la livraison)',
                  '(الدفع عند الاستلام)',
                  '(cash on delivery)',
                )}
              </p>
              {view.sellerOrders?.length ? (
                // Where each seller's part stands: the link is also the order's follow-up page.
                <ul className="follow-status">
                  {view.sellerOrders.map((part) => (
                    <li key={part.sellerName}>
                      <bdi>{part.sellerName}</bdi>
                      <strong>{orderText(locale, liveCheckoutEnabled())[part.status]}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {lang(locale, 'Vendeurs', 'البائعون', 'Sellers')} :{' '}
                  <bdi>{view.sellerNames.join(', ')}</bdi>
                </p>
              )}
              {view.answer === null ? (
                <form action={answerConfirmationAction} className="order-form">
                  <input type="hidden" name="ref" value={decodeURIComponent(ref)} />
                  <input type="hidden" name="lang" value={locale} />
                  <button
                    className="button button--primary"
                    name="answer"
                    value="CONFIRMED"
                    type="submit"
                  >
                    {lang(
                      locale,
                      'Oui, je confirme ma commande',
                      'نعم، أؤكد طلبي',
                      'Yes, I confirm my order',
                    )}
                  </button>
                  <button
                    className="button button--secondary"
                    name="answer"
                    value="DISOWNED"
                    type="submit"
                  >
                    {lang(
                      locale,
                      'Je n’ai pas passé cette commande',
                      'لم أقم بهذا الطلب',
                      'I did not place this order',
                    )}
                  </button>
                  <p>
                    {lang(
                      locale,
                      'Les boutiques préparent votre commande dès que vous la confirmez. Sans réponse, elle est annulée au bout de 48 h. Votre réponse ne peut plus être modifiée ensuite.',
                      'تحضّر المتاجر طلبك بمجرد تأكيده. بدون رد، يُلغى بعد 48 ساعة. لا يمكن تعديل ردّك بعد ذلك.',
                      'Shops prepare your order as soon as you confirm it. Without an answer, it is cancelled after 48 h. Your answer cannot be changed afterwards.',
                    )}
                  </p>
                </form>
              ) : (
                <p role="status">
                  {view.answer === 'CONFIRMED'
                    ? lang(
                        locale,
                        'Merci : votre commande est confirmée, les boutiques peuvent la préparer.',
                        'شكرًا: تم تأكيد طلبك، ويمكن للمتاجر تحضيره.',
                        'Thank you: your order is confirmed, the shops can prepare it.',
                      )
                    : lang(
                        locale,
                        'C’est noté : cette commande ne sera pas préparée et les vendeurs sont prévenus. Avec le paiement à la livraison, vous ne payez que si vous acceptez un colis.',
                        'تم التسجيل: لن يُحضَّر هذا الطلب وأُبلغ البائعون. مع الدفع عند الاستلام، لا تدفع إلا إذا قبلت الطرد.',
                        'Noted: this order will not be prepared and the sellers are told. With cash on delivery, you only pay if you accept a parcel.',
                      )}
                </p>
              )}
            </>
          )}
        </div>
      </section>
    </SiteChrome>
  );
}
