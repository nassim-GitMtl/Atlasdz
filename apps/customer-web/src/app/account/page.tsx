import { cookies } from 'next/headers';
import { WhatsAppForm } from '@/components/whatsapp-form';
import { CartReminderForm } from '@/components/cart-reminder-form';
import { CompleteAccountForm } from '@/components/complete-account-form';
import { getCartReminders, getDeals, getDeliveryHistory, getWhatsApp } from '@/lib/orders-api';
import { DealsForm } from '@/components/deals-form';
import { AdsChoice } from '@/components/ads-consent';
import { ADS_COOKIE, adsConfigured, marketingConfig } from '@/lib/marketing';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isPlaceholderEmail, phoneOfAccountEmail } from '@atlas/contracts';
import { ChangePasswordForm, DeleteAccountForm, PhoneForm } from '@/components/account-forms';
import { CustomerSessionForm } from '@/components/cart-forms';
import { SiteChrome } from '@/components/site-chrome';
import { getAccount, getPhone } from '@/lib/account-api';
import { accountCopy } from '@/lib/account-copy';
import { customerToken } from '@/lib/cart-api';
import { lang, localizedHref, type SearchParams, resolveLocale, text } from '@/lib/i18n';
import { listStockAlerts } from '@/lib/stock-alerts-api';

export const metadata: Metadata = { robots: { index: false } };

export default async function Account({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = resolveLocale(params.lang);
  const t = accountCopy[locale];
  const token = await customerToken();
  if (!token) redirect(localizedHref('/login', locale));
  const data = await Promise.all([getAccount(token), getPhone(token)]).catch(() => null);
  if (data === null) redirect(localizedHref('/login', locale));
  const [account, phone] = data;
  const whatsapp = await getWhatsApp(token)
    .then((choice) => choice.optedIn)
    .catch(() => false);
  const cartReminders = await getCartReminders(token)
    .then((choice) => choice.enabled)
    .catch(() => null);
  const adsChoice = (await cookies()).get(ADS_COOKIE)?.value;
  const history = await getDeliveryHistory(token).catch(() => null);
  const deals = await getDeals(token)
    .then((choice) => choice.enabled)
    .catch(() => null);
  const noEmail = isPlaceholderEmail(account.email);
  // Signed up with a mobile (owner, 2026-12-18): that number is the sign-in.
  const signInPhone = phoneOfAccountEmail(account.email);
  // Products the customer waits for (optional: an outage hides the list, not the page).
  const alerts = await listStockAlerts(token).catch(() => []);
  return (
    <SiteChrome locale={locale} pathname="/account" searchParams={params}>
      <section className="page-container auth-page">
        <h1>{t.title}</h1>
        {account.guest && (
          <div className="cart-empty" id="finish">
            <h2>{lang(locale, 'Finaliser mon compte', 'إتمام حسابي', 'Finish my account')}</h2>
            <CompleteAccountForm locale={locale} email={noEmail ? null : account.email} />
          </div>
        )}
        {/* Redesign R7 (canvas approved 2026-12-12): one tile per account area. */}
        <nav className="account-tiles" aria-label={t.title}>
          {(
            [
              [
                '/orders',
                'Vos commandes',
                'طلباتك',
                'Your orders',
                'Suivre, annuler avant acceptation, confirmer la réception',
                'تتبع، إلغاء قبل القبول، تأكيد الاستلام',
                'Track, cancel before acceptance, confirm receipt',
              ],
              [
                '/support',
                'Retours et aide',
                'الإرجاع والمساعدة',
                'Returns and help',
                'Ouvrir une demande sur une commande, suivre vos dossiers',
                'فتح طلب بخصوص طلبية، متابعة ملفاتك',
                'Open a request about an order, follow your cases',
              ],
              [
                '/contact',
                'Contactez-nous',
                'اتصل بنا',
                'Contact us',
                'Écrire à l’équipe Atlas DZ',
                'راسل فريق أطلس',
                'Write to the Atlas DZ team',
              ],
              [
                '/messages',
                'Messages',
                'الرسائل',
                'Messages',
                'Vos échanges avec les boutiques, commande par commande',
                'محادثاتك مع المتاجر، طلبًا بطلب',
                'Your chats with shops, order by order',
              ],
              [
                '/favorites',
                'Favoris',
                'المفضلة',
                'Favourites',
                'Les produits que vous avez gardés',
                'المنتجات التي حفظتها',
                'Products you saved',
              ],
              [
                '/notifications',
                'Notifications',
                'الإشعارات',
                'Notifications',
                'Toutes les nouvelles de vos commandes',
                'كل مستجدات طلباتك',
                'All news about your orders',
              ],
              [
                '#security',
                'Connexion et sécurité',
                'الدخول والأمان',
                'Sign-in and security',
                'E-mail, téléphone et mot de passe',
                'البريد والهاتف وكلمة المرور',
                'Email, phone and password',
              ],
              [
                '/account/blocked',
                'Boutiques bloquées',
                'المتاجر المحظورة',
                'Blocked shops',
                'Les boutiques que vous ne voulez plus voir',
                'المتاجر التي لا تريد رؤيتها',
                'Shops you no longer want to see',
              ],
              [
                '#privacy',
                'Vos données',
                'بياناتك',
                'Your data',
                'Télécharger vos données ou supprimer le compte',
                'تنزيل بياناتك أو حذف الحساب',
                'Download your data or delete the account',
              ],
            ] as const
          ).map(([target, fr, ar, en, bodyFr, bodyAr, bodyEn]) => (
            <Link
              key={target}
              className="account-tile"
              href={target.startsWith('#') ? target : localizedHref(target, locale)}
            >
              <strong>{lang(locale, fr, ar, en)}</strong>
              <span>{lang(locale, bodyFr, bodyAr, bodyEn)}</span>
            </Link>
          ))}
        </nav>
        <div className="auth-grid">
          <div className="cart-empty" id="security">
            <h2>{t.email}</h2>
            {signInPhone ? (
              <p>
                {lang(
                  locale,
                  'Vous vous connectez avec votre téléphone : ',
                  'تسجّل الدخول برقم هاتفك: ',
                  'You sign in with your phone: ',
                )}
                <bdi dir="ltr">{signInPhone}</bdi>
              </p>
            ) : noEmail ? (
              // Ordered with a name and a phone only: the order's private link follows it.
              <p>
                {lang(
                  locale,
                  'Aucun e-mail : suivez vos commandes avec leur lien privé, ou ci-dessous sur cet appareil.',
                  'لا يوجد بريد: تابع طلباتك عبر رابطها الخاص، أو أدناه على هذا الجهاز.',
                  'No email: follow your orders with their private link, or below on this device.',
                )}
              </p>
            ) : (
              <>
                <p dir="ltr">{account.email}</p>
                <p>{account.emailVerified ? t.verified : t.unverified}</p>
                {!account.emailVerified && (
                  <Link href={localizedHref('/verify-email', locale)}>{t.resend}</Link>
                )}
              </>
            )}
            <p>
              <Link href={localizedHref('/orders', locale)}>{t.orders}</Link>
            </p>
            <p>
              <Link href={localizedHref('/account/blocked', locale)}>
                {lang(locale, 'Bloqués et masqués', 'المحظورون والمخفيون', 'Blocked and hidden')}
              </Link>
            </p>
            <CustomerSessionForm locale={locale} logout />
          </div>
          {!noEmail && (
            <div className="cart-empty">
              <h2>{t.passwordTitle}</h2>
              <p>{t.passwordBody}</p>
              <ChangePasswordForm locale={locale} />
            </div>
          )}
          {phone.required && (
            <div className="cart-empty">
              <h2>{t.phoneTitle}</h2>
              <p>{t.phoneBody}</p>
              {phone.verified ? (
                <p>
                  {t.phoneVerified} <span dir="ltr">{phone.phone}</span>
                </p>
              ) : (
                <PhoneForm locale={locale} />
              )}
            </div>
          )}
          {alerts.length > 0 && (
            <div className="cart-empty">
              <h2>
                {lang(
                  locale,
                  'Alertes de retour en stock',
                  'تنبيهات العودة إلى المخزون',
                  'Back-in-stock alerts',
                )}
              </h2>
              <ul className="stock-alert-list">
                {alerts.map((alert) => (
                  <li key={alert.slug}>
                    <Link href={localizedHref(`/product/${alert.slug}`, locale)}>
                      {text(alert.title, locale)}
                    </Link>
                  </li>
                ))}
              </ul>
              <p>
                {lang(
                  locale,
                  'Un e-mail par produit, dès son retour. Annulez depuis la page du produit.',
                  'رسالة واحدة لكل منتج فور عودته. يمكنك الإلغاء من صفحة المنتج.',
                  'One email per product, as soon as it is back. Cancel from the product page.',
                )}
              </p>
            </div>
          )}
          <div className="cart-empty">
            <h2>{lang(locale, 'Suivi par WhatsApp', 'المتابعة عبر واتساب', 'WhatsApp updates')}</h2>
            <WhatsAppForm locale={locale} optedIn={whatsapp} />
          </div>
          {cartReminders !== null && (
            <div className="cart-empty">
              <h2>{lang(locale, 'Rappels de panier', 'تذكيرات السلة', 'Cart reminders')}</h2>
              <CartReminderForm locale={locale} enabled={cartReminders} />
            </div>
          )}
          {history !== null && (
            <div className="cart-empty" id="delivery-history">
              <h2>
                {lang(
                  locale,
                  'Mon historique de livraison',
                  'سجل التوصيل الخاص بي',
                  'My delivery history',
                )}
              </h2>
              <p>
                {lang(
                  locale,
                  `✓ ${history.deliveredOrders} livrée(s) · ✕ ${history.recentFailedDeliveries} refusée(s) ou non livrée(s) ces 90 jours · ${history.cancelledOrders} annulée(s)`,
                  `✓ ${history.deliveredOrders} مُسلَّم · ✕ ${history.recentFailedDeliveries} مرفوض أو غير مُسلَّم خلال 90 يومًا · ${history.cancelledOrders} ملغى`,
                  `✓ ${history.deliveredOrders} delivered · ✕ ${history.recentFailedDeliveries} refused or not delivered in 90 days · ${history.cancelledOrders} cancelled`,
                )}
              </p>
              <p className="muted">
                {lang(
                  locale,
                  'Les boutiques voient ces nombres (jamais les noms des autres boutiques). À partir de 2 colis refusés en 90 jours, la boutique vous appelle avant d’envoyer ; à partir de 3, le paiement à la livraison est suspendu.',
                  'ترى المتاجر هذه الأعداد (دون أسماء المتاجر الأخرى). ابتداءً من طردين مرفوضين خلال 90 يومًا يتصل بك المتجر قبل الإرسال؛ وابتداءً من 3 يُعلَّق الدفع عند الاستلام.',
                  'Shops see these numbers (never other shops’ names). From 2 refused parcels in 90 days, the shop calls you before sending; from 3, cash on delivery is suspended.',
                )}
              </p>
            </div>
          )}
          {deals !== null && (
            <div className="cart-empty" id="deals">
              <h2>
                {lang(locale, 'Bons plans et nouveautés', 'العروض والجديد', 'Deals and news')}
              </h2>
              <DealsForm locale={locale} enabled={deals} />
            </div>
          )}
          <div className="cart-empty" id="privacy">
            <h2>{t.privacyTitle}</h2>
            <p>{t.privacyBody}</p>
            <a className="button button--secondary" href="/account/export" download>
              {t.download}
            </a>
            {adsConfigured(marketingConfig(process.env)) && (
              <AdsChoice locale={locale} choice={adsChoice === 'no' ? 'no' : 'yes'} />
            )}
            <h3>{t.deleteTitle}</h3>
            <p>{t.deleteBody}</p>
            {noEmail ? (
              // No password to confirm with: support closes the account.
              <p>
                <Link href={localizedHref('/support', locale)}>
                  {lang(
                    locale,
                    'Demander la suppression au support',
                    'اطلب الحذف من الدعم',
                    'Ask support to delete it',
                  )}
                </Link>
              </p>
            ) : (
              <DeleteAccountForm locale={locale} />
            )}
          </div>
        </div>
      </section>
    </SiteChrome>
  );
}
