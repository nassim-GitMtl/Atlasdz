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
                      'Votre réponse est transmise aux vendeurs. Elle ne peut plus être modifiée ensuite.',
                      'يُرسَل ردّك إلى البائعين، ولا يمكن تعديله بعد ذلك.',
                      'Your answer goes to the sellers. It cannot be changed afterwards.',
                    )}
                  </p>
                </form>
              ) : (
                <p role="status">
                  {view.answer === 'CONFIRMED'
                    ? lang(
                        locale,
                        'Merci : votre confirmation est transmise aux vendeurs.',
                        'شكرًا: تم إرسال تأكيدك إلى البائعين.',
                        'Thank you: your confirmation has been passed to the sellers.',
                      )
                    : lang(
                        locale,
                        'C’est noté : les vendeurs sont prévenus que vous n’avez pas passé cette commande. Avec le paiement à la livraison, vous ne payez que si vous acceptez un colis.',
                        'تم التسجيل: أُبلغ البائعون بأنك لم تقم بهذا الطلب. مع الدفع عند الاستلام، لا تدفع إلا إذا قبلت الطرد.',
                        'Noted: the sellers are told you did not place this order. With cash on delivery, you only pay if you accept a parcel.',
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
