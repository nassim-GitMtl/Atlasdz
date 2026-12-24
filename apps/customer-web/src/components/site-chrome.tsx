import { AccountSheet } from './mobile-tabs';
import { CategoryBar, CategoryTiles } from './category-bar';
import {
  Bell,
  House,
  SquaresFour,
  GlobeHemisphereWest,
  Lifebuoy,
  ChatCircleText,
  MagnifyingGlass,
  Money,
  Receipt,
  ShoppingCart,
  Heart,
  Storefront,
  Truck,
  UserCircle,
} from '@phosphor-icons/react/dist/ssr';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';

import {
  contentLocale,
  copy,
  languageSwitchHref,
  localizedHref,
  type Locale,
  type SearchParams,
  lang,
  languageNames,
  locales,
  text,
} from '@/lib/i18n';

import { DocumentLocale } from './document-locale';
import { CommuneSheet, DeliverTo } from './deliver-to';
import { cookies } from 'next/headers';
import { COMMUNE_COOKIE, readCommune } from '@/lib/commune-cookie';
import { SearchSuggest } from './search-suggest';
import { InstallApp } from './pwa';
import { LEGAL_PAGES, legalTitles } from '@/lib/legal-content';
import { getCart, customerToken } from '@/lib/cart-api';
import { getAccountLocation, listInbox, listNotifications } from '@/lib/orders-api';
import { MarkAllRead, NotificationBell } from './notification-bell';
import { InboxRow } from './inbox-row';
import { NotificationRow } from './notification-row';
import { readGuestCart } from '@/lib/guest-cart';
import { getCategories } from '@/lib/catalog-api';

const navCopy = {
  fr: {
    account: 'Mon compte',
    favorites: 'Favoris',
    cart: 'Panier',
    orders: 'Commandes',
    notifications: 'Notifications',
    help: 'Aide et retours',
    all: 'Tout le catalogue',
    actions: 'Compte et panier',
    services: 'Suivi et aide',
    facts: [
      [
        'Chaque vendeur prépare et livre sa commande',
        'Plusieurs vendeurs dans un panier : une commande et une livraison par vendeur',
      ],
      [
        'Frais de livraison fixés par le vendeur',
        'Selon votre commune, affichés au récapitulatif avant de confirmer',
      ],
      ['Paiement à la livraison', 'Vous payez le vendeur ou son livreur, pas Atlas DZ'],
    ],
    legal: 'Informations légales',
  },
  en: {
    account: 'My account',
    favorites: 'Favourites',
    cart: 'Cart',
    orders: 'Orders',
    notifications: 'Notifications',
    help: 'Help and returns',
    all: 'All products',
    actions: 'Account and cart',
    services: 'Tracking and help',
    facts: [
      [
        'Each seller prepares and delivers its order',
        'Several sellers in one cart: one order and one delivery per seller',
      ],
      [
        'Delivery fees set by the seller',
        'Based on your commune, shown at review before you confirm',
      ],
      ['Cash on delivery', 'You pay the seller or its courier, not Atlas DZ'],
    ],
    legal: 'Legal information',
  },
  ar: {
    account: 'حسابي',
    favorites: 'المفضلة',
    cart: 'السلة',
    orders: 'طلباتي',
    notifications: 'الإشعارات',
    help: 'المساعدة والإرجاع',
    all: 'كل الكتالوج',
    actions: 'الحساب والسلة',
    services: 'المتابعة والمساعدة',
    facts: [
      ['كل بائع يحضّر ويوصل طلبه', 'عدة بائعين في سلة واحدة: طلب وتوصيل مستقل لكل بائع'],
      ['يحدد البائع رسوم التوصيل', 'حسب بلديتك، وتظهر في الملخص قبل التأكيد'],
      ['الدفع عند الاستلام', 'تدفع للبائع أو لمندوبه، وليس لأطلس DZ'],
    ],
    legal: 'معلومات قانونية',
  },
} as const;

/**
 * The commune chosen once on the site (cookie), shown and changeable from the header. A new
 * browser of a signed-in client starts from the account's commune (owner, 2026-12-18).
 */
async function DeliverToSlot({ locale }: { readonly locale: Locale }) {
  const saved = readCommune((await cookies()).get(COMMUNE_COOKIE)?.value);
  if (saved) return <DeliverTo locale={locale} saved={saved} />;
  const token = await customerToken();
  const commune = token
    ? await getAccountLocation(token)
        .then((location) => location.commune)
        .catch(() => null)
    : null;
  if (!commune) return <DeliverTo locale={locale} saved={null} />;
  const restored = { id: commune.id, name: commune.name[contentLocale(locale)] };
  return <DeliverTo locale={locale} saved={restored} fromAccount />;
}

/** The first-visit commune sheet, only when neither this browser nor the account has one. */
async function CommuneSheetSlot({ locale }: { readonly locale: Locale }) {
  if (readCommune((await cookies()).get(COMMUNE_COOKIE)?.value)) return null;
  const token = await customerToken();
  const commune = token
    ? await getAccountLocation(token)
        .then((location) => location.commune)
        .catch(() => null)
    : null;
  return commune ? null : <CommuneSheet locale={locale} />;
}

/** Items in the cart (account cart, or the cookie cart when signed out). */
async function cartCount(): Promise<number> {
  const token = await customerToken();
  const lines = token
    ? await getCart(token)
        .then((cart) => cart.items)
        .catch(() => [])
    : await readGuestCart();
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

/**
 * The bell for signed-in customers (approved 2026-12-10): the latest order updates, mark all,
 * see all. Streams in after the header; nothing shows when signed out or unavailable.
 */
async function HeaderBell({ locale, label }: { readonly locale: Locale; readonly label: string }) {
  const token = await customerToken();
  if (!token) return null;
  const [page, inbox] = await Promise.all([
    listNotifications(token).catch(() => null),
    listInbox(token).catch(() => null),
  ]);
  if (!page && !inbox) return null;
  // Order updates and the other notifications (owner, 2026-12-18), newest first.
  const latest = [
    ...(page?.items ?? []).map((item) => ({ at: item.occurredAt, order: item, inbox: null })),
    ...(inbox?.items ?? []).map((item) => ({ at: item.createdAt, order: null, inbox: item })),
  ]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 8);
  const unread = (page?.unreadCount ?? 0) + (inbox?.unreadCount ?? 0);
  return (
    <NotificationBell label={label} count={unread}>
      <div className="bell-panel__head">
        <strong>{label}</strong>
        {unread > 0 && <MarkAllRead locale={locale} />}
      </div>
      {latest.length === 0 ? (
        <p className="bell-panel__empty">
          {lang(
            locale,
            'Vos notifications apparaîtront ici.',
            'ستظهر إشعاراتك هنا.',
            'Your notifications will show here.',
          )}
        </p>
      ) : (
        <div className="bell-panel__list">
          {latest.map((entry) =>
            entry.order ? (
              <NotificationRow
                key={`${entry.order.sellerOrderId}:${entry.order.version}`}
                item={entry.order}
                locale={locale}
              />
            ) : entry.inbox ? (
              <InboxRow key={entry.inbox.id} item={entry.inbox} locale={locale} />
            ) : null,
          )}
        </div>
      )}
      <Link className="bell-panel__all" href={localizedHref('/notifications', locale)}>
        {lang(locale, 'Tout voir', 'عرض الكل', 'See all')} <span aria-hidden="true">→</span>
      </Link>
    </NotificationBell>
  );
}

/** Streams in after the header, so no page waits for the cart. */
async function CartBadge({ locale }: { readonly locale: Locale }) {
  const items = await cartCount();
  if (items === 0) return null;
  return (
    <span className="cart-count">
      <span aria-hidden="true">{items > 99 ? '99+' : items}</span>
      <span className="sr-only">
        {lang(locale, `(${items} articles)`, `(${items} منتجات)`, `(${items} items)`)}
      </span>
    </span>
  );
}

/** « Toutes / Maison et cuisine / … » before the search box (redesign, 2026-12-12). */
async function SearchCategory({ locale }: { readonly locale: Locale }) {
  const categories = await getCategories().catch(() => null);
  if (!categories || categories.length === 0) return null;
  return (
    <>
      <label className="sr-only" htmlFor="search-category">
        {lang(locale, 'Catégorie', 'الفئة', 'Category')}
      </label>
      <select
        id="search-category"
        name="category"
        className="header-search__category"
        defaultValue=""
      >
        <option value="">{lang(locale, 'Toutes', 'الكل', 'All')}</option>
        {categories.map((category) => (
          <option key={category.slug} value={category.slug}>
            {text(category.title, locale)}
          </option>
        ))}
      </select>
    </>
  );
}

/** Real catalogue categories; streams in so the header never waits on them. */
interface SiteChromeProps {
  readonly children: ReactNode;
  readonly locale: Locale;
  readonly pathname: string;
  readonly searchParams: SearchParams;
  readonly searchValue?: string | undefined;
}

export function SiteChrome({
  children,
  locale,
  pathname,
  searchParams,
  searchValue = '',
}: SiteChromeProps) {
  const t = copy[locale];
  // The synthetic-catalogue ribbon is for local/test runs only, never a deployed shop.
  const preview =
    process.env.SYNTHETIC_CATALOG_PREVIEW === 'true' ||
    (process.env.SYNTHETIC_CATALOG_PREVIEW !== 'false' &&
      ['local', 'test'].includes(process.env.APP_ENV ?? ''));
  const nav = navCopy[locale];
  const current = (path: string) => (pathname === path ? 'page' : undefined);

  return (
    <div className="site-root" dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale}>
      <DocumentLocale locale={locale} />
      <a className="skip-link" href="#main-content">
        {t.skip}
      </a>
      {preview ? (
        <aside className="preview-ribbon" aria-label={t.preview}>
          <span>{t.preview}</span>
          <small>{t.previewDetail}</small>
        </aside>
      ) : null}
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" href={localizedHref('/', locale)} aria-label={t.brandLabel}>
            <Image src="/assets/atlas-loop-mark.png" alt="" width={48} height={42} priority />
            <span>atlas dz</span>
          </Link>
          <form className="header-search" action="/search" role="search">
            {/* Redesign (canvas approved 2026-12-12): a category first, like the big shops. */}
            <Suspense fallback={null}>
              <SearchCategory locale={locale} />
            </Suspense>
            <label className="sr-only" htmlFor="catalog-search">
              {t.searchLabel}
            </label>
            <SearchSuggest
              locale={locale}
              defaultValue={searchValue}
              placeholder={t.searchPlaceholder}
            />
            <input name="lang" type="hidden" value={locale} />
            <button type="submit" aria-label={t.searchAction}>
              <MagnifyingGlass aria-hidden="true" size={20} weight="bold" />
            </button>
          </form>
          {/* Beside the logo on a phone, as in the app (owner, 2026-12-24). */}
          <div className="header-deliver">
            <Suspense fallback={null}>
              <DeliverToSlot locale={locale} />
            </Suspense>
          </div>
          <nav className="header-actions" aria-label={nav.actions}>
            <details className="language-menu desktop-only">
              <summary aria-label={lang(locale, 'Langue', 'اللغة', 'Language')}>
                <GlobeHemisphereWest aria-hidden="true" size={20} />
                <span lang={locale}>{languageNames[locale]}</span>
              </summary>
              <ul>
                {locales.map((option) => (
                  <li key={option}>
                    <Link
                      href={languageSwitchHref(pathname, option, searchParams)}
                      hrefLang={option}
                      lang={option}
                      aria-current={option === locale ? 'true' : undefined}
                    >
                      {languageNames[option]}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
            <Link
              className="desktop-only"
              href={localizedHref('/favorites', locale)}
              aria-current={current('/favorites')}
            >
              <Heart aria-hidden="true" size={22} />
              <span className="action-label">{nav.favorites}</span>
            </Link>
            <Suspense fallback={null}>
              <HeaderBell locale={locale} label={nav.notifications} />
            </Suspense>
            <Link
              className="desktop-only header-two-line"
              href={localizedHref('/account', locale)}
              aria-current={current('/account')}
            >
              <small>{lang(locale, 'Bonjour', 'مرحبًا', 'Hello')}</small>
              <strong>
                {lang(locale, 'Compte et listes', 'الحساب والقوائم', 'Account & lists')}
              </strong>
            </Link>
            <Link
              className="desktop-only header-two-line header-orders"
              href={localizedHref('/orders', locale)}
              aria-current={current('/orders')}
            >
              <small>{lang(locale, 'Retours', 'المرتجعات', 'Returns')}</small>
              <strong>{lang(locale, 'et commandes', 'والطلبات', '& orders')}</strong>
            </Link>
            <Link
              className="nav-cart desktop-only"
              href={localizedHref('/cart', locale)}
              aria-current={current('/cart')}
            >
              <ShoppingCart aria-hidden="true" size={22} />
              <span className="action-label">{nav.cart}</span>
              <Suspense fallback={null}>
                <CartBadge locale={locale} />
              </Suspense>
            </Link>
          </nav>
        </div>
        <div className="header-sub">
          {/* Categories bar (approved 2026-12-10): menu panel + popular chips. */}
          <Suspense fallback={<div className="category-bar" />}>
            <CategoryBar locale={locale} pathname={pathname} />
          </Suspense>
          <nav className="service-nav" aria-label={nav.services}>
            <Link href={localizedHref('/orders', locale)} aria-current={current('/orders')}>
              <Receipt aria-hidden="true" size={18} />
              {nav.orders}
            </Link>
            <Link
              href={localizedHref('/notifications', locale)}
              aria-current={current('/notifications')}
            >
              <Bell aria-hidden="true" size={18} />
              {nav.notifications}
            </Link>
            <Link href={localizedHref('/messages', locale)} aria-current={current('/messages')}>
              <ChatCircleText aria-hidden="true" size={18} />
              {lang(locale, 'Messages', 'الرسائل', 'Messages')}
            </Link>
            <Link href={localizedHref('/support', locale)} aria-current={current('/support')}>
              <Lifebuoy aria-hidden="true" size={18} />
              {nav.help}
            </Link>
            {process.env['SELLER_CENTER_ORIGIN'] ? (
              <a
                className="sell-link"
                href={`${process.env['SELLER_CENTER_ORIGIN']}/?lang=${locale}`}
              >
                {lang(locale, 'Vendre sur Atlas DZ', 'بِع على Atlas DZ', 'Sell on Atlas DZ')}
              </a>
            ) : null}
          </nav>
        </div>
      </header>
      {/* The app's categories, where products are looked for (owner, 2026-12-24). */}
      {pathname === '/' || pathname === '/search' || pathname.startsWith('/category/') ? (
        <Suspense fallback={<div className="category-tiles" />}>
          <CategoryTiles
            locale={locale}
            pathname={pathname}
            imports={searchParams['import'] === '1'}
          />
        </Suspense>
      ) : null}
      <main id="main-content">{children}</main>
      {/* Phones (approved 2026-12-10): the shop works like an app, with a bottom tab bar. */}
      <nav className="mobile-tabs" aria-label={lang(locale, 'Navigation', 'التنقل', 'Navigation')}>
        <Link className="mobile-tab" href={localizedHref('/', locale)} aria-current={current('/')}>
          <House aria-hidden="true" size={24} />
          <span>{lang(locale, 'Accueil', 'الرئيسية', 'Home')}</span>
        </Link>
        <Link
          className="mobile-tab"
          href={localizedHref('/favorites', locale)}
          aria-current={current('/favorites')}
        >
          <Heart aria-hidden="true" size={24} />
          <span>{nav.favorites}</span>
        </Link>
        <Link
          className="mobile-tab mobile-tab--cart"
          href={localizedHref('/cart', locale)}
          aria-current={current('/cart')}
        >
          <span className="mobile-tab__icon">
            <ShoppingCart aria-hidden="true" size={24} />
            <Suspense fallback={null}>
              <CartBadge locale={locale} />
            </Suspense>
          </span>
          <span>{nav.cart}</span>
        </Link>
        <Link
          className="mobile-tab"
          href={localizedHref('/orders', locale)}
          aria-current={pathname.startsWith('/orders') ? 'page' : undefined}
        >
          <Receipt aria-hidden="true" size={24} />
          <span>{nav.orders}</span>
        </Link>
        <AccountSheet
          summary={
            <>
              <UserCircle aria-hidden="true" size={24} />
              <span>{lang(locale, 'Compte', 'الحساب', 'Account')}</span>
            </>
          }
        >
          <p className="mobile-sheet__title">{nav.account}</p>
          <ul className="mobile-sheet__list">
            {(
              [
                ['/account', UserCircle, nav.account],
                ['/messages', ChatCircleText, lang(locale, 'Messages', 'الرسائل', 'Messages')],
                ['/notifications', Bell, nav.notifications],
                [
                  '/categories',
                  SquaresFour,
                  lang(locale, 'Toutes les catégories', 'كل الفئات', 'All categories'),
                ],
                ['/support', Lifebuoy, nav.help],
              ] as const
            ).map(([path, Icon, name]) => (
              <li key={path}>
                <Link href={localizedHref(path, locale)} aria-current={current(path)}>
                  <Icon aria-hidden="true" size={20} />
                  {name}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mobile-sheet__label">{lang(locale, 'Langue', 'اللغة', 'Language')}</p>
          <div className="mobile-sheet__languages">
            {locales.map((option) => (
              <Link
                key={option}
                href={languageSwitchHref(pathname, option, searchParams)}
                hrefLang={option}
                lang={option}
                aria-current={option === locale ? 'true' : undefined}
              >
                {languageNames[option]}
              </Link>
            ))}
          </div>
        </AccountSheet>
      </nav>
      <Suspense fallback={null}>
        <CommuneSheetSlot locale={locale} />
      </Suspense>
      <footer className="site-footer">
        <ul className="footer-facts">
          {nav.facts.map(([title, body], index) => {
            const FactIcon = [Storefront, Truck, Money][index] ?? Storefront;
            return (
              <li key={title}>
                <FactIcon aria-hidden="true" size={22} />
                <span>
                  <strong>{title}</strong> {body}
                </span>
              </li>
            );
          })}
        </ul>
        {/* Redesign R7 (canvas approved 2026-12-12): back to top, then four columns. */}
        <a className="footer-top" href="#main-content">
          {lang(locale, 'Retour en haut', 'العودة إلى الأعلى', 'Back to top')}
        </a>
        <div className="footer-main footer-main--r7">
          <div>
            <Link className="footer-brand" href={localizedHref('/', locale)}>
              atlas dz
            </Link>
            <p>{t.footerScope}</p>
            <InstallApp locale={locale} />
          </div>
          <nav className="footer-links" aria-label={lang(locale, 'Découvrir', 'اكتشف', 'Discover')}>
            <strong>
              {lang(locale, 'Découvrir Atlas DZ', 'اكتشف Atlas DZ', 'Discover Atlas DZ')}
            </strong>
            <Link href={localizedHref('/search', locale)}>{nav.all}</Link>
            <Link href={localizedHref('/categories', locale)}>
              {lang(locale, 'Toutes les catégories', 'كل الفئات', 'All categories')}
            </Link>
          </nav>
          {process.env['SELLER_CENTER_ORIGIN'] ? (
            <nav className="footer-links" aria-label={lang(locale, 'Vendre', 'البيع', 'Sell')}>
              <strong>{lang(locale, 'Vendre', 'البيع', 'Sell')}</strong>
              <a href={`${process.env['SELLER_CENTER_ORIGIN']}/?lang=${locale}`}>
                {lang(locale, 'Vendre sur Atlas DZ', 'بِع على Atlas DZ', 'Sell on Atlas DZ')}
              </a>
            </nav>
          ) : null}
          <nav className="footer-links" aria-label={nav.services}>
            <strong>{lang(locale, 'Besoin d’aide ?', 'تحتاج مساعدة؟', 'Need help?')}</strong>
            <Link href={localizedHref('/support', locale)}>{nav.help}</Link>
            <Link href={localizedHref('/contact', locale)}>
              {lang(locale, 'Contactez-nous', 'اتصل بنا', 'Contact us')}
            </Link>
            <Link href={localizedHref('/orders', locale)}>
              {lang(locale, 'Suivre une commande', 'تتبع طلبًا', 'Track an order')}
            </Link>
          </nav>
          <nav className="footer-links" aria-label={nav.legal}>
            <strong>{lang(locale, 'Informations', 'معلومات', 'Information')}</strong>
            {LEGAL_PAGES.map((page) => (
              <Link key={page} href={localizedHref(`/legal/${page}`, locale)}>
                {legalTitles[locale][page]}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
