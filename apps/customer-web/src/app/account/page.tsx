import { cookies } from 'next/headers';
import {
  Bell,
  BellRinging,
  ChatsCircle,
  CheckCircle,
  Database,
  DownloadSimple,
  EnvelopeSimple,
  Heart,
  Lifebuoy,
  Prohibit,
  Receipt,
  ShieldCheck,
  Truck,
  UserCircle,
  WarningCircle,
} from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';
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

/** One part of the account (owner, 2026-12-23: « re do it »): icon, title, short intro, rows. */
function Part({
  id,
  icon,
  title,
  intro,
  children,
}: {
  readonly id: string;
  readonly icon: ReactNode;
  readonly title: string;
  readonly intro?: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="account-part" id={id} aria-labelledby={`${id}-title`}>
      <header className="account-part__head">
        <span className="account-part__icon" aria-hidden="true">
          {icon}
        </span>
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          {intro && <p>{intro}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

/** A setting: its name with its status on one line, then its details and buttons. */
function Row({
  id,
  title,
  side,
  children,
}: {
  readonly id?: string;
  readonly title: string;
  readonly side?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <div className="account-row" id={id}>
      <div className="account-row__top">
        <h3>{title}</h3>
        {side}
      </div>
      {children}
    </div>
  );
}

/** Confirmed (green) or still to do (amber), always with its words, never colour alone. */
function Status({ ok, children }: { readonly ok: boolean; readonly children: ReactNode }) {
  return (
    <span className={`account-status ${ok ? 'account-status--ok' : 'account-status--todo'}`}>
      {ok ? (
        <CheckCircle aria-hidden="true" size={16} weight="fill" />
      ) : (
        <WarningCircle aria-hidden="true" size={16} weight="fill" />
      )}
      {children}
    </span>
  );
}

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
  const tiles = [
    [
      '/orders',
      Receipt,
      'Vos commandes',
      'طلباتك',
      'Your orders',
      'Suivre, annuler avant acceptation, confirmer la réception',
      'تتبع، إلغاء قبل القبول، تأكيد الاستلام',
      'Track, cancel before acceptance, confirm receipt',
    ],
    [
      '/support',
      Lifebuoy,
      'Retours et aide',
      'الإرجاع والمساعدة',
      'Returns and help',
      'Ouvrir une demande sur une commande, suivre vos dossiers',
      'فتح طلب بخصوص طلبية، متابعة ملفاتك',
      'Open a request about an order, follow your cases',
    ],
    [
      '/contact',
      EnvelopeSimple,
      'Contactez-nous',
      'اتصل بنا',
      'Contact us',
      'Écrire à l’équipe Atlas DZ',
      'راسل فريق أطلس',
      'Write to the Atlas DZ team',
    ],
    [
      '/messages',
      ChatsCircle,
      'Messages',
      'الرسائل',
      'Messages',
      'Vos échanges avec les boutiques, commande par commande',
      'محادثاتك مع المتاجر، طلبًا بطلب',
      'Your chats with shops, order by order',
    ],
    [
      '/favorites',
      Heart,
      'Favoris',
      'المفضلة',
      'Favourites',
      'Les produits que vous avez gardés',
      'المنتجات التي حفظتها',
      'Products you saved',
    ],
    [
      '/notifications',
      Bell,
      'Notifications',
      'الإشعارات',
      'Notifications',
      'Toutes les nouvelles de vos commandes',
      'كل مستجدات طلباتك',
      'All news about your orders',
    ],
    [
      '#security',
      ShieldCheck,
      'Connexion et sécurité',
      'الدخول والأمان',
      'Sign-in and security',
      'E-mail, téléphone et mot de passe',
      'البريد والهاتف وكلمة المرور',
      'Email, phone and password',
    ],
    [
      '/account/blocked',
      Prohibit,
      'Boutiques bloquées',
      'المتاجر المحظورة',
      'Blocked shops',
      'Les boutiques que vous ne voulez plus voir',
      'المتاجر التي لا تريد رؤيتها',
      'Shops you no longer want to see',
    ],
    [
      '#privacy',
      Database,
      'Vos données',
      'بياناتك',
      'Your data',
      'Télécharger vos données ou supprimer le compte',
      'تنزيل بياناتك أو حذف الحساب',
      'Download your data or delete the account',
    ],
  ] as const;
  return (
    <SiteChrome locale={locale} pathname="/account" searchParams={params}>
      <section className="page-container auth-page account-page">
        <header className="account-head">
          <span className="account-head__avatar" aria-hidden="true">
            {noEmail ? <UserCircle size={30} /> : account.email.charAt(0).toUpperCase()}
          </span>
          <div className="account-head__who">
            <h1>{t.title}</h1>
            <p>
              {signInPhone ? (
                <bdi dir="ltr">{signInPhone}</bdi>
              ) : noEmail ? (
                lang(
                  locale,
                  'Compte sans e-mail',
                  'حساب بدون بريد إلكتروني',
                  'Account without email',
                )
              ) : (
                <bdi dir="ltr">{account.email}</bdi>
              )}
            </p>
          </div>
          <div className="account-head__out">
            <CustomerSessionForm locale={locale} logout />
          </div>
        </header>
        {account.guest && (
          <div className="account-finish" id="finish">
            <h2>{lang(locale, 'Finaliser mon compte', 'إتمام حسابي', 'Finish my account')}</h2>
            <CompleteAccountForm locale={locale} email={noEmail ? null : account.email} />
          </div>
        )}
        {/* Redesign R7 (canvas approved 2026-12-12): one tile per account area. */}
        <nav className="account-tiles" aria-label={t.title}>
          {tiles.map(([target, Icon, fr, ar, en, bodyFr, bodyAr, bodyEn]) => (
            <Link
              key={target}
              className="account-tile"
              href={target.startsWith('#') ? target : localizedHref(target, locale)}
            >
              <span className="account-tile__icon" aria-hidden="true">
                <Icon size={22} />
              </span>
              <strong>{lang(locale, fr, ar, en)}</strong>
              <span>{lang(locale, bodyFr, bodyAr, bodyEn)}</span>
            </Link>
          ))}
        </nav>
        <div className="account-parts">
          <Part
            id="security"
            icon={<ShieldCheck size={22} />}
            title={lang(locale, 'Connexion et sécurité', 'الدخول والأمان', 'Sign-in and security')}
            intro={lang(
              locale,
              'E-mail, téléphone et mot de passe',
              'البريد والهاتف وكلمة المرور',
              'Email, phone and password',
            )}
          >
            {signInPhone ? (
              <Row
                title={lang(locale, 'Connexion par téléphone', 'الدخول بالهاتف', 'Phone sign-in')}
                side={<bdi dir="ltr">{signInPhone}</bdi>}
              >
                <p>
                  {lang(
                    locale,
                    'Vous vous connectez avec ce numéro.',
                    'تسجّل الدخول بهذا الرقم.',
                    'You sign in with this number.',
                  )}
                </p>
              </Row>
            ) : noEmail ? (
              // Ordered with a name and a phone only: the order's private link follows it.
              <Row title={t.email}>
                <p>
                  {lang(
                    locale,
                    'Aucun e-mail : suivez vos commandes avec leur lien privé, ou dans « Vos commandes » sur cet appareil.',
                    'لا يوجد بريد: تابع طلباتك عبر رابطها الخاص، أو في «طلباتك» على هذا الجهاز.',
                    'No email: follow your orders with their private link, or in “Your orders” on this device.',
                  )}
                </p>
              </Row>
            ) : (
              <Row
                title={t.email}
                side={
                  <Status ok={account.emailVerified}>
                    {account.emailVerified
                      ? t.verified
                      : lang(locale, 'Non confirmée', 'غير مؤكد', 'Not confirmed')}
                  </Status>
                }
              >
                <p className="account-row__value">
                  <bdi dir="ltr">{account.email}</bdi>
                </p>
                {!account.emailVerified && (
                  <>
                    <p>
                      {lang(
                        locale,
                        'Confirmez-la pour pouvoir commander.',
                        'أكّده لتتمكن من الطلب.',
                        'Confirm it to be able to order.',
                      )}
                    </p>
                    <Link
                      className="button button--primary"
                      href={localizedHref('/verify-email', locale)}
                    >
                      {t.resend}
                    </Link>
                  </>
                )}
              </Row>
            )}
            {phone.required && (
              <Row
                title={t.phoneTitle}
                side={
                  phone.verified ? (
                    <Status ok>{lang(locale, 'Confirmé', 'مؤكد', 'Confirmed')}</Status>
                  ) : undefined
                }
              >
                {phone.verified ? (
                  <p className="account-row__value">
                    <bdi dir="ltr">{phone.phone}</bdi>
                  </p>
                ) : (
                  <>
                    <p>{t.phoneBody}</p>
                    <PhoneForm locale={locale} />
                  </>
                )}
              </Row>
            )}
            {!noEmail && (
              <Row title={t.passwordTitle}>
                <p>{t.passwordBody}</p>
                <details className="account-more">
                  <summary className="button button--secondary">{t.changePassword}</summary>
                  <ChangePasswordForm locale={locale} />
                </details>
              </Row>
            )}
          </Part>
          <Part
            id="choices"
            icon={<BellRinging size={22} />}
            title={lang(
              locale,
              'Notifications et suivi',
              'الإشعارات والمتابعة',
              'Notifications and updates',
            )}
            intro={lang(
              locale,
              'Choisissez ce que vous recevez.',
              'اختر ما تريد استلامه.',
              'Choose what you receive.',
            )}
          >
            <Row
              title={lang(locale, 'Suivi par WhatsApp', 'المتابعة عبر واتساب', 'WhatsApp updates')}
            >
              <WhatsAppForm locale={locale} optedIn={whatsapp} />
            </Row>
            {cartReminders !== null && (
              <Row title={lang(locale, 'Rappels de panier', 'تذكيرات السلة', 'Cart reminders')}>
                <CartReminderForm locale={locale} enabled={cartReminders} />
              </Row>
            )}
            {deals !== null && (
              <Row
                id="deals"
                title={lang(locale, 'Bons plans et nouveautés', 'العروض والجديد', 'Deals and news')}
              >
                <DealsForm locale={locale} enabled={deals} />
              </Row>
            )}
            {alerts.length > 0 && (
              <Row
                title={lang(
                  locale,
                  'Alertes de retour en stock',
                  'تنبيهات العودة إلى المخزون',
                  'Back-in-stock alerts',
                )}
              >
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
              </Row>
            )}
          </Part>
          {history !== null && (
            <Part
              id="delivery-history"
              icon={<Truck size={22} />}
              title={lang(
                locale,
                'Mon historique de livraison',
                'سجل التوصيل الخاص بي',
                'My delivery history',
              )}
            >
              <dl className="account-stats">
                <div>
                  <dt>{lang(locale, 'Livrées', 'مُسلَّمة', 'Delivered')}</dt>
                  <dd>{history.deliveredOrders}</dd>
                </div>
                <div>
                  <dt>
                    {lang(
                      locale,
                      'Refusées ou non livrées (90 jours)',
                      'مرفوضة أو غير مُسلَّمة (90 يومًا)',
                      'Refused or not delivered (90 days)',
                    )}
                  </dt>
                  <dd>{history.recentFailedDeliveries}</dd>
                </div>
                <div>
                  <dt>{lang(locale, 'Annulées', 'ملغاة', 'Cancelled')}</dt>
                  <dd>{history.cancelledOrders}</dd>
                </div>
              </dl>
              {(history.codBlocked || history.confirmByPhone) && (
                <p>
                  <Status ok={false}>
                    {history.codBlocked
                      ? lang(
                          locale,
                          'Paiement à la livraison suspendu pour le moment.',
                          'الدفع عند الاستلام معلّق حاليًا.',
                          'Cash on delivery is suspended for now.',
                        )
                      : lang(
                          locale,
                          'Les boutiques vous appellent avant d’envoyer.',
                          'تتصل بك المتاجر قبل الإرسال.',
                          'Shops call you before sending.',
                        )}
                  </Status>
                </p>
              )}
              <p className="muted">
                {lang(
                  locale,
                  'Les boutiques voient ces nombres (jamais les noms des autres boutiques). À partir de 2 colis refusés en 90 jours, la boutique vous appelle avant d’envoyer ; à partir de 3, le paiement à la livraison est suspendu.',
                  'ترى المتاجر هذه الأعداد (دون أسماء المتاجر الأخرى). ابتداءً من طردين مرفوضين خلال 90 يومًا يتصل بك المتجر قبل الإرسال؛ وابتداءً من 3 يُعلَّق الدفع عند الاستلام.',
                  'Shops see these numbers (never other shops’ names). From 2 refused parcels in 90 days, the shop calls you before sending; from 3, cash on delivery is suspended.',
                )}
              </p>
            </Part>
          )}
          <Part
            id="privacy"
            icon={<Database size={22} />}
            title={t.privacyTitle}
            intro={t.privacyBody}
          >
            <Row
              title={lang(locale, 'Copie de vos données', 'نسخة من بياناتك', 'Copy of your data')}
            >
              <a className="button button--secondary" href="/account/export" download>
                <DownloadSimple aria-hidden="true" size={18} />
                {t.download}
              </a>
            </Row>
            {adsConfigured(marketingConfig(process.env)) && (
              <Row title={lang(locale, 'Publicités', 'الإعلانات', 'Ads')}>
                <AdsChoice locale={locale} choice={adsChoice === 'no' ? 'no' : 'yes'} />
              </Row>
            )}
            <Row title={t.deleteTitle}>
              <p>{t.deleteBody}</p>
              {noEmail ? (
                // No password to confirm with: support closes the account.
                <Link className="button button--secondary" href={localizedHref('/support', locale)}>
                  {lang(
                    locale,
                    'Demander la suppression au support',
                    'اطلب الحذف من الدعم',
                    'Ask support to delete it',
                  )}
                </Link>
              ) : (
                <details className="account-more account-more--danger">
                  <summary className="button button--secondary">{t.deleteTitle}</summary>
                  <DeleteAccountForm locale={locale} />
                </details>
              )}
            </Row>
          </Part>
        </div>
      </section>
    </SiteChrome>
  );
}
