import {
  ArrowUUpLeft,
  ChartLineUp,
  Bell,
  ChatCircleText,
  ChatsCircle,
  ClockCounterClockwise,
  Flag,
  FolderSimple,
  Gauge,
  ChatCenteredText,
  WhatsappLogo,
  Speedometer,
  IdentificationCard,
  Lifebuoy,
  Package,
  PlusSquare,
  Percent,
  Megaphone,
  Coins,
  CreditCard,
  Receipt,
  ShieldCheck,
  Star,
  SquaresFour,
  RocketLaunch,
  List,
  Storefront,
  Tag,
  Ticket,
  Truck,
  UserCircle,
  Users,
  UsersThree,
  UserGear,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  copy,
  href,
  intlLocale,
  lang,
  languageNames,
  locales,
  money,
  type Locale,
} from '@/lib/i18n';
import { staffCopy } from '@/lib/staff-copy';
import { DocumentLocale } from './document-locale';
import { FormFeedback } from './form-feedback';
import { orderCopy } from '@/lib/orders-copy';
import { deliveryCopy } from '@/lib/delivery-copy';
import { supportCopy } from '@/lib/support-copy';
import { LogoutForm } from './logout-form';
import { InstallApp } from './pwa';
import { authCopy } from '@/lib/auth-copy';
import { accessToken, accountKind, isAdministrator, otherSpace } from '@/lib/session';
import { minutesLeft, parseSupport, SUPPORT_COOKIE, supportBand } from '@/lib/support-mode';
import { exitActAsAction } from '@/app/admin/act-as-actions';
import { cookies } from 'next/headers';
import { getInbox, getQueues } from '@/lib/admin';
import { myPermissions } from '@/lib/roles';
import { getBillAlert, listNotifications, listSellerOrders, listTeamTickets } from '@/lib/api';
import { NotificationRefresh } from './notification-refresh';
import { AccountMenu, LanguageLinks } from './account-menu';
import { MarkAllRead, NotificationBell } from './notification-bell';
import { NotificationRow } from './notification-row';
import { messagesToAnswer } from '@/lib/messages-to-answer';
import { WaitingMessageRow } from './waiting-message-row';
import { StaffInboxRow } from './staff-inbox-row';
import type { OrderNotification, StaffInboxItem } from '@atlas/contracts';

/** The permission each menu page needs (custom roles; pages not listed are for everyone). */
const SHOP_ACCESS: Record<string, string> = {
  '/orders': 'order.read',
  '/preorders': 'order.read',
  '/returns': 'order.read',
  '/offers': 'offer.read',
  '/coupons': 'shop.coupons.view',
  '/promotions': 'offer.update',
  '/products': 'shop.products.view',
  '/shop': 'shop.profile.view',
  '/start': 'shop.profile.view',
  '/delivery': 'delivery.read',
  '/promote': 'shop.billing.view',
  '/billing': 'shop.billing.view',
  '/accounts': 'shop.billing.view',
  '/reviews': 'shop.reviews.view',
  '/questions': 'shop.reviews.view',
  '/support': 'support.manage',
  '/messages': 'support.manage',
  '/help': 'support.manage',
  '/team': 'seller.team.manage',
};
const STAFF_ACCESS: Record<string, string> = {
  '/moderation/sellers': 'admin.sellers.view',
  '/admin/profiles': 'admin.sellers.view',
  '/admin/sellers': 'admin.sellers.view',
  '/moderation/products': 'admin.products.view',
  '/moderation': 'admin.offers.view',
  '/admin/orders': 'admin.orders.view',
  '/admin/returns': 'admin.orders.view',
  '/support': 'admin.support.view',
  '/admin/help': 'admin.support.view',
  '/admin/reports': 'admin.moderation.view',
  '/admin/content-reports': 'admin.moderation.view',
  '/admin/questions': 'admin.moderation.view',
  '/admin/reviews': 'admin.moderation.view',
  '/admin/customers': 'admin.customers.view',
  '/admin/staff': 'staff.manage',
  '/admin/revenue': 'admin.billing.view',
  '/admin/delivery': 'admin.delivery.view',
  '/admin/speed': 'marketplace.dashboard',
  '/admin/categories': 'admin.catalog.view',
  '/admin/audit': 'admin.audit.view',
  '/admin/whatsapp': 'admin.orders.view',
  '/admin/announcements': 'staff.manage',
};

const groups = {
  fr: {
    toApprove: 'À valider',
    support: 'Support',
    accounts: 'Comptes',
    platform: 'Plateforme',
    sellersQueue: 'Vendeurs',
    productsQueue: 'Produits',
    offersQueue: 'Offres',
    orders: 'Commandes',
    categories: 'Catégories',
    shop: 'Ma boutique',
    staff: 'Équipe Atlas DZ',
    dashboard: 'Tableau de bord',
    notifications: 'Notifications',
    offers: 'Offres à valider',
    account: 'Mon compte',
    escalations: 'Demandes escaladées',
    vendors: 'Comptes vendeurs',
    customers: 'Comptes clients',
    reviews: 'Avis clients',
    audit: 'Journal d’audit',
    questions: 'Questions clients',
    reports: 'Produits signalés',
    team: 'Équipe',
    coupons: 'Codes promo',
  },
  en: {
    toApprove: 'To approve',
    support: 'Support',
    accounts: 'Accounts',
    platform: 'Platform',
    sellersQueue: 'Sellers',
    productsQueue: 'Products',
    offersQueue: 'Offers',
    orders: 'Orders',
    categories: 'Categories',
    shop: 'My shop',
    staff: 'Atlas DZ team',
    dashboard: 'Dashboard',
    notifications: 'Notifications',
    offers: 'Offers to approve',
    account: 'My account',
    escalations: 'Escalated requests',
    vendors: 'Seller accounts',
    customers: 'Customer accounts',
    reviews: 'Customer reviews',
    audit: 'Audit log',
    questions: 'Customer questions',
    reports: 'Reported products',
    team: 'Team',
    coupons: 'Discount codes',
  },
  ar: {
    toApprove: 'للمراجعة',
    support: 'الدعم',
    accounts: 'الحسابات',
    platform: 'المنصة',
    sellersQueue: 'البائعون',
    productsQueue: 'المنتجات',
    offersQueue: 'العروض',
    orders: 'الطلبات',
    categories: 'الفئات',
    shop: 'متجري',
    staff: 'فريق Atlas DZ',
    dashboard: 'لوحة التحكم',
    notifications: 'الإشعارات',
    offers: 'عروض للمراجعة',
    account: 'حسابي',
    escalations: 'طلبات مُصعَّدة',
    vendors: 'حسابات البائعين',
    customers: 'حسابات الزبائن',
    reviews: 'تقييمات الزبائن',
    audit: 'سجل التدقيق',
    questions: 'أسئلة الزبائن',
    reports: 'منتجات مُبلَّغ عنها',
    team: 'الفريق',
    coupons: 'رموز التخفيض',
  },
} as const;

interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly Icon: Icon;
  readonly prefix?: boolean;
  /** Items waiting there (staff queues). */
  readonly count?: number;
}

function NavGroup({
  title,
  items,
  currentPath,
  locale,
}: {
  readonly title: string;
  readonly items: readonly NavItem[];
  readonly currentPath: string;
  readonly locale: Locale;
}) {
  return (
    <div className="nav-group">
      <span className="nav-group__title">{title}</span>
      {items.map(({ path, label, Icon, prefix, count }) => {
        const active = prefix ? currentPath.startsWith(path) : currentPath === path;
        return (
          <Link
            key={path}
            className={active ? 'nav-link active' : 'nav-link'}
            href={href(path, locale)}
            aria-current={active ? 'page' : undefined}
          >
            <Icon aria-hidden="true" size={20} weight={active ? 'fill' : 'regular'} />
            {label}
            {count !== undefined && count > 0 && <span className="nav-count">{count}</span>}
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Phones: a bottom bar with the most used sections and « Menu », which opens every section as a
 * grouped list, like an app. No script: a <details> element, remounted on each page so it
 * starts closed. The side menu stays for wider screens.
 */
function MobileNav({
  tabs,
  groups,
  currentPath,
  locale,
}: {
  readonly tabs: readonly NavItem[];
  readonly groups: readonly { readonly title: string; readonly items: readonly NavItem[] }[];
  readonly currentPath: string;
  readonly locale: Locale;
}) {
  const label = lang(locale, 'Menu', 'القائمة', 'Menu');
  return (
    <nav className="mobile-tabs" aria-label={lang(locale, 'Navigation', 'التنقل', 'Navigation')}>
      {tabs.map(({ path, label: name, Icon, prefix, count }) => {
        const active = prefix ? currentPath.startsWith(path) : currentPath === path;
        return (
          <Link
            key={path}
            className={active ? 'mobile-tab active' : 'mobile-tab'}
            href={href(path, locale)}
            aria-current={active ? 'page' : undefined}
          >
            <span className="mobile-tab__icon">
              <Icon aria-hidden="true" size={24} weight={active ? 'fill' : 'regular'} />
              {count !== undefined && count > 0 && (
                <span className="mobile-tab__count">{count > 99 ? '99+' : count}</span>
              )}
            </span>
            <span className="mobile-tab__label">{name}</span>
          </Link>
        );
      })}
      <details className="mobile-menu" key={currentPath}>
        <summary className="mobile-tab">
          <span className="mobile-tab__icon">
            <List aria-hidden="true" size={24} />
          </span>
          <span className="mobile-tab__label">{label}</span>
        </summary>
        <div className="mobile-menu__sheet">
          <p className="mobile-menu__title">{label}</p>
          {groups.map((group, index) => (
            <NavGroup
              key={group.title || `group-${index}`}
              title={group.title}
              items={group.items}
              currentPath={currentPath}
              locale={locale}
            />
          ))}
        </div>
      </details>
    </nav>
  );
}

const AUTH_PATHS = new Set([
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/local-login',
]);

/** The navy panel of the sign-in screens: what the space is for, in true words only. */
function AuthBrand({ locale }: { readonly locale: Locale }) {
  const points = [
    lang(
      locale,
      'Paiement à la livraison, encaissé par votre livreur',
      'الدفع عند الاستلام، يحصّله موصّلك',
      'Cash on delivery, collected by your courier',
    ),
    lang(
      locale,
      'Yalidine et vos autres livreurs',
      'ياليدين وموصّلوك الآخرون',
      'Yalidine and your other couriers',
    ),
    lang(
      locale,
      'L’équipe Atlas joignable depuis « Aide Atlas »',
      'فريق أطلس متاح عبر «مساعدة أطلس»',
      'The Atlas team reachable from « Atlas help »',
    ),
  ];
  return (
    <aside className="auth-brand">
      <p className="auth-brand__mark" dir="ltr">
        atlas<span>dz</span>
      </p>
      <div className="auth-brand__text">
        <h2>
          {lang(
            locale,
            'Gérez votre boutique Atlas DZ',
            'أدر متجرك على أطلس ديزاد',
            'Run your Atlas DZ shop',
          )}
        </h2>
        <p>
          {lang(
            locale,
            'Commandes, produits, livraison et messages clients au même endroit, sur ordinateur et dans l’app.',
            'الطلبات والمنتجات والتوصيل ورسائل العملاء في مكان واحد، على الحاسوب وفي التطبيق.',
            'Orders, products, delivery and customer messages in one place, on computer and in the app.',
          )}
        </p>
      </div>
      <ul>
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </aside>
  );
}

export async function Shell({
  locale,
  currentPath,
  signedIn = false,
  local = false,
  children,
}: {
  readonly locale: Locale;
  readonly currentPath: string;
  readonly signedIn?: boolean;
  readonly local?: boolean;
  readonly children: ReactNode;
}) {
  const t = copy[locale];
  // Sign-in, sign-up and password screens: the navy brand panel beside the form (owner, 2026-12-22).
  const auth = !signedIn && AUTH_PATHS.has(currentPath);
  const g = groups[locale];
  // Older sessions have no hint: show both menus; the API still decides what each can do.
  const kind = signedIn ? await accountKind() : undefined;
  const switchTo = signedIn ? await otherSpace() : undefined;
  // « Agir comme cette boutique »: the red band while an admin works as a shop (display only).
  const support = signedIn ? parseSupport((await cookies()).get(SUPPORT_COOKIE)?.value) : null;
  const shop: NavItem[] = [
    { path: '/', label: g.dashboard, Icon: SquaresFour },
    // Shop set-up steps and progress (owner, 2026-12-11).
    {
      path: '/start',
      label: lang(locale, 'Démarrage', 'البداية', 'Getting started'),
      Icon: RocketLaunch,
    },
    { path: '/orders', label: orderCopy[locale].title, Icon: Receipt, prefix: true },
    // Pre-orders with a deposit and an import list (owner, 2026-12-20).
    {
      path: '/preorders',
      label: lang(locale, 'Précommandes', 'الطلبات المسبقة', 'Pre-orders'),
      Icon: Package,
    },
    // Undelivered parcels coming back (owner, 2026-12-24).
    {
      path: '/returns',
      label: lang(locale, 'Retours', 'المرتجعات', 'Returns'),
      Icon: ArrowUUpLeft,
    },
    // Order messages with customers (owner, 2026-12-10).
    {
      path: '/messages',
      label: lang(locale, 'Messages', 'الرسائل', 'Messages'),
      Icon: ChatCenteredText,
      prefix: true,
    },
    { path: '/offers', label: t.offers, Icon: Tag, prefix: true },
    // « Mettre en promo » (owner, 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v).
    {
      path: '/promotions',
      label: lang(locale, 'Promotions', 'التخفيضات', 'Sales'),
      Icon: Percent,
    },
    { path: '/coupons', label: g.coupons, Icon: Ticket },
    // The list; "Proposer un produit" (the guided form) is its first button.
    {
      path: '/products',
      label: lang(locale, 'Mes produits', 'منتجاتي', 'My products'),
      Icon: PlusSquare,
      prefix: true,
    },
    { path: '/shop', label: lang(locale, 'Ma boutique', 'متجري', 'My shop'), Icon: Storefront },
    { path: '/delivery', label: deliveryCopy[locale].title, Icon: Truck },
    // Revenue (approved canvas EDjqPJg5qiN7FN6SWesqmN).
    {
      path: '/promote',
      label: lang(locale, 'Mettre en avant', 'إبراز المنتجات', 'Promote'),
      Icon: Megaphone,
    },
    // What the shop really earns (owner, 2026-12-24).
    {
      path: '/accounts',
      label: lang(locale, 'Bilan', 'الحصيلة', 'Accounts'),
      Icon: ChartLineUp,
      prefix: true,
    },
    {
      path: '/billing',
      label: lang(locale, 'Abonnement et factures', 'الاشتراك والفواتير', 'Plan and bills'),
      Icon: CreditCard,
    },
    { path: '/reviews', label: g.reviews, Icon: Star },
    { path: '/questions', label: g.questions, Icon: ChatCircleText },
    { path: '/support', label: supportCopy[locale].title, Icon: Lifebuoy },
    // Shop ↔ Atlas team requests (owner, 2026-12-22).
    {
      path: '/help',
      label: lang(locale, 'Aide Atlas', 'مساعدة أطلس', 'Atlas help'),
      Icon: ChatsCircle,
      prefix: true,
    },
    { path: '/team', label: g.team, Icon: UsersThree },
  ];
  // Each member sees what their role allows (custom roles); when the permissions cannot be read,
  // the administrator's pages follow the sign-in hint, as before. The API checks every call.
  const can = signedIn && kind ? await myPermissions() : null;
  const admin = kind !== 'staff' || can !== null || (await isAdministrator());
  const staffGroups: { title: string; items: NavItem[] }[] = [
    { title: '', items: [{ path: '/admin', label: g.dashboard, Icon: Gauge }] },
    {
      title: g.toApprove,
      items: [
        { path: '/moderation/sellers', label: g.sellersQueue, Icon: Storefront },
        { path: '/moderation/products', label: g.productsQueue, Icon: Package },
        { path: '/moderation', label: g.offersQueue, Icon: ShieldCheck },
        {
          path: '/admin/profiles',
          label: lang(locale, 'Profils', 'الملفات', 'Profiles'),
          Icon: IdentificationCard,
        },
      ],
    },
    {
      title: g.support,
      items: [
        { path: '/admin/orders', label: g.orders, Icon: Receipt, prefix: true },
        {
          path: '/admin/returns',
          label: lang(locale, 'Retours', 'المرتجعات', 'Returns'),
          Icon: ArrowUUpLeft,
        },
        // Sellers already reach support from their own menu.
        ...(kind === 'staff' ? [{ path: '/support', label: g.escalations, Icon: Lifebuoy }] : []),
        {
          path: '/admin/help',
          label: lang(locale, 'Messages', 'الرسائل', 'Messages'),
          Icon: ChatsCircle,
          prefix: true,
        },
        { path: '/admin/reports', label: g.reports, Icon: Flag },
        {
          path: '/admin/content-reports',
          label: lang(locale, 'Contenus signalés', 'محتوى مُبلَّغ عنه', 'Reported content'),
          Icon: ChatCenteredText,
        },
        { path: '/admin/questions', label: g.questions, Icon: ChatCircleText },
        { path: '/admin/reviews', label: g.reviews, Icon: Star },
        { path: '/admin/whatsapp', label: 'WhatsApp', Icon: WhatsappLogo },
        {
          path: '/admin/announcements',
          label: lang(locale, 'Annonces', 'الإعلانات', 'Announcements'),
          Icon: Megaphone,
        },
      ],
    },
    {
      title: g.accounts,
      items: [
        { path: '/admin/sellers', label: g.vendors, Icon: IdentificationCard, prefix: true },
        ...(admin
          ? [
              { path: '/admin/customers', label: g.customers, Icon: Users },
              { path: '/admin/staff', label: staffCopy[locale].title, Icon: UserGear },
            ]
          : []),
      ],
    },
    ...(admin
      ? [
          {
            title: g.platform,
            items: [
              {
                path: '/admin/revenue',
                label: lang(locale, 'Revenus', 'الإيرادات', 'Revenue'),
                Icon: Coins,
              },
              {
                path: '/admin/delivery',
                label: lang(locale, 'Livraison', 'التوصيل', 'Delivery'),
                Icon: Truck,
              },
              {
                path: '/admin/speed',
                label: lang(locale, 'Vitesse', 'السرعة', 'Speed'),
                Icon: Speedometer,
              },
              { path: '/admin/categories', label: g.categories, Icon: FolderSimple },
              { path: '/admin/audit', label: g.audit, Icon: ClockCounterClockwise },
            ],
          },
        ]
      : []),
  ];
  if (can) {
    const needs = kind === 'staff' ? STAFF_ACCESS : SHOP_ACCESS;
    const allowed = (item: NavItem) => {
      const need = needs[item.path];
      return need === undefined || can.has(need);
    };
    shop.splice(0, shop.length, ...shop.filter(allowed));
    for (const group of staffGroups) group.items = group.items.filter(allowed);
    staffGroups.splice(
      0,
      staffGroups.length,
      ...staffGroups.filter((group) => group.items.length > 0),
    );
  }
  // Customer messages to answer, on the shop menu and in the bell (left out if unreadable).
  let messages: Awaited<ReturnType<typeof messagesToAnswer>> = null;
  if (signedIn && kind !== 'staff') {
    const token = await accessToken();
    // Order conversations and clients writing before an order (owner, 2026-12-18).
    // With the orders still to accept, prepare or ship, on Commandes (owner, 2026-12-20).
    // « À répondre » until answered or closed (owner, 2026-12-23); unread ones on an older API.
    const [toAnswer, waiting, help] = token
      ? await Promise.all([
          messagesToAnswer(token).catch(() => null),
          listSellerOrders(token, {
            statuses: ['AWAITING_SELLER', 'ACCEPTED', 'PREPARING'],
            limit: 500,
          })
            .then((page) => page.items.length)
            .catch(() => 0),
          // Team answers not read yet, on « Aide Atlas » (owner, 2026-12-22).
          listTeamTickets(token)
            .then((list) => list.unread)
            .catch(() => 0),
        ])
      : [null, 0, 0];
    messages = toAnswer;
    const counts: Record<string, number> = {
      '/messages': toAnswer?.count ?? 0,
      '/orders': waiting,
      '/help': help,
    };
    shop.splice(
      0,
      shop.length,
      ...shop.map((item) => {
        const count = counts[item.path];
        return count ? { ...item, count } : item;
      }),
    );
  }
  // What waits for staff, shown on the menu (left out if the counts cannot be read).
  if (kind === 'staff') {
    const token = await accessToken();
    const [queues, shopRequests] = token
      ? await Promise.all([
          getQueues(token).catch(() => null),
          listTeamTickets(token, true, 'OPEN')
            .then((list) => list.items.length)
            .catch(() => 0),
        ])
      : [null, 0];
    if (queues) {
      const counts: Record<string, number> = {
        '/moderation': queues.offers,
        '/moderation/products': queues.products,
        '/moderation/sellers': queues.sellers,
        '/admin/reports': queues.reports,
        '/admin/orders': queues.lateOrders,
        '/support': queues.escalations,
        '/admin/profiles': queues.profiles ?? 0,
        '/admin/help': shopRequests,
      };
      for (const group of staffGroups)
        group.items = group.items.map((item) => {
          const count = counts[item.path];
          return count === undefined ? item : { ...item, count };
        });
    }
  }
  const common: NavItem[] = [
    {
      path: kind === 'staff' ? '/admin/notifications' : '/notifications',
      label: g.notifications,
      Icon: Bell,
    },
    {
      path: '/account',
      label: kind === 'staff' ? g.account : authCopy[locale].accountTitle,
      Icon: UserCircle,
    },
  ];
  const isStaff = kind === 'staff';
  // The bell: the latest order news for shops; for staff, what waits for them.
  let latest: readonly OrderNotification[] = [];
  let waiting: readonly StaffInboxItem[] = [];
  const notificationCount = signedIn
    ? await accessToken().then(async (token) => {
        if (!token) return undefined;
        if (isStaff) {
          // The work feed, as the member's role allows (approved 2026-12-10).
          const inbox = await getInbox(token).catch(() => null);
          if (!inbox) return undefined;
          waiting = inbox.items.slice(0, 6);
          return inbox.total;
        }
        return listNotifications(token)
          .then((page) => {
            latest = page.items.slice(0, 6);
            return page.unreadCount + (messages?.count ?? 0);
          })
          .catch(() => undefined);
      })
    : undefined;
  const waitingMessages = messages?.items.slice(0, 5) ?? [];
  // An unpaid bill stays in view on every page until it is paid (sellers only).
  const bill =
    signedIn && !isStaff
      ? await accessToken().then((token) =>
          token
            ? getBillAlert(token)
                .then((r) => r.alert)
                .catch(() => null)
            : null,
        )
      : null;
  const notificationItem = common[0];
  if (notificationCount !== undefined && notificationItem)
    common[0] = { ...notificationItem, count: notificationCount };
  const current = (item: NavItem) =>
    item.prefix ? currentPath.startsWith(item.path) : currentPath === item.path;
  const crumbGroup = isStaff ? staffGroups.find((group) => group.items.some(current)) : undefined;
  const crumb = crumbGroup?.items.find(current);
  return (
    <div
      className={
        isStaff ? 'workspace workspace--staff' : auth ? 'workspace workspace--auth' : 'workspace'
      }
    >
      <DocumentLocale locale={locale} />
      {signedIn && <NotificationRefresh />}
      <a className="skip-link" href="#content">
        {t.skip}
      </a>
      <aside className="sidebar">
        <Link className="wordmark" href={href('/', locale)} aria-label="atlas dz">
          <Image src="/icons/atlas-mark.png" alt="" width={32} height={28} />
          <span dir="ltr">atlas dz</span>
          <small>{isStaff ? g.staff : t.workspace}</small>
        </Link>
        {signedIn && (
          <nav aria-label={t.workspace}>
            {kind !== 'staff' && (
              <NavGroup title={g.shop} items={shop} currentPath={currentPath} locale={locale} />
            )}
            {kind !== 'seller' &&
              staffGroups.map((group) => (
                <NavGroup
                  key={group.title || 'home'}
                  title={group.title}
                  items={group.items}
                  currentPath={currentPath}
                  locale={locale}
                />
              ))}
            <NavGroup title="" items={common} currentPath={currentPath} locale={locale} />
          </nav>
        )}
        {!isStaff && (
          <div className="seller-note">
            <strong>{t.responsibility}</strong>
            <p>{t.responsibilityBody}</p>
          </div>
        )}
        <InstallApp locale={locale} />
      </aside>
      {signedIn && (
        <MobileNav
          tabs={
            isStaff
              ? [
                  staffGroups.flatMap((g2) => g2.items).find((i) => i.path === '/admin'),
                  staffGroups
                    .flatMap((g2) => g2.items)
                    .find((i) => i.path === '/moderation/sellers'),
                  staffGroups
                    .flatMap((g2) => g2.items)
                    .find((i) => i.path === '/moderation/products'),
                ].filter((item): item is NavItem => item !== undefined)
              : shop.filter((item) => ['/', '/orders', '/products'].includes(item.path))
          }
          groups={[
            ...(kind !== 'staff' ? [{ title: g.shop, items: shop }] : []),
            ...(kind !== 'seller' ? staffGroups : []),
            { title: '', items: common },
          ]}
          currentPath={currentPath}
          locale={locale}
        />
      )}
      <div className="main-column">
        <header className="topbar">
          <div className="topbar-start">
            {isStaff && signedIn && (
              <span className="staff-pill">
                {lang(locale, 'Administration', 'الإدارة', 'Administration')}
              </span>
            )}
            {crumbGroup && crumb ? (
              <ol
                className="crumbs"
                aria-label={lang(locale, 'Fil d’Ariane', 'مسار التنقل', 'Breadcrumb')}
              >
                <li>{crumbGroup.title || g.staff}</li>
                <li aria-current="page">{crumb.label}</li>
              </ol>
            ) : (
              <span className="section-label">{isStaff ? g.staff : t.workspace}</span>
            )}
          </div>
          <div className="top-actions">
            {signedIn && (
              <NotificationBell label={g.notifications} count={notificationCount}>
                <div className="bell-panel__head">
                  <strong>
                    {isStaff ? lang(locale, 'À traiter', 'للمعالجة', 'To handle') : g.notifications}
                  </strong>
                  {/* Messages leave by answering or closing them, not by reading. */}
                  {!isStaff && (notificationCount ?? 0) > (messages?.count ?? 0) && (
                    <MarkAllRead locale={locale} />
                  )}
                </div>
                {isStaff ? (
                  waiting.length === 0 ? (
                    <p className="bell-panel__empty">
                      {lang(locale, 'Rien en attente.', 'لا شيء في الانتظار.', 'Nothing waiting.')}
                    </p>
                  ) : (
                    <div className="bell-panel__list">
                      {waiting.map((item) => (
                        <StaffInboxRow
                          key={`${item.type}:${item.id}`}
                          item={item}
                          locale={locale}
                        />
                      ))}
                    </div>
                  )
                ) : latest.length + waitingMessages.length === 0 ? (
                  <p className="bell-panel__empty">
                    {lang(locale, 'Tout est à jour.', 'كل شيء محدَّث.', 'You are all caught up.')}
                  </p>
                ) : (
                  <div className="bell-panel__list">
                    {waitingMessages.map((item) => (
                      <WaitingMessageRow key={item.threadId} item={item} locale={locale} />
                    ))}
                    {latest.map((item) => (
                      <NotificationRow
                        key={`${item.sellerOrderId}:${item.version}`}
                        item={item}
                        locale={locale}
                        compact
                      />
                    ))}
                  </div>
                )}
                <Link
                  className="bell-panel__all"
                  href={href(isStaff ? '/admin/notifications' : '/notifications', locale)}
                >
                  {lang(locale, 'Tout voir', 'عرض الكل', 'See all')}{' '}
                  <span aria-hidden="true">→</span>
                </Link>
              </NotificationBell>
            )}
            {signedIn ? (
              // Account menu (approved 2026-12-10): nothing wraps in the top bar.
              <AccountMenu
                label={lang(
                  locale,
                  'Mon compte et langue',
                  'حسابي واللغة',
                  'My account and language',
                )}
                heading={isStaff ? g.staff : t.workspace}
              >
                <p className="account-menu__label">{lang(locale, 'Langue', 'اللغة', 'Language')}</p>
                <LanguageLinks
                  links={locales.map((option) => ({
                    href: href(currentPath, option),
                    code: option,
                    name: languageNames[option],
                    current: option === locale,
                  }))}
                />
                <hr />
                <Link className="account-menu__item" href={href('/account', locale)}>
                  <UserCircle aria-hidden="true" size={18} />
                  {isStaff ? g.account : authCopy[locale].accountTitle}
                </Link>
                {switchTo && (
                  <LogoutForm
                    locale={locale}
                    switchTo={switchTo}
                    label={
                      switchTo === 'staff'
                        ? authCopy[locale].switchToStaff
                        : authCopy[locale].switchToSeller
                    }
                  />
                )}
                <LogoutForm locale={locale} />
              </AccountMenu>
            ) : (
              <details className="language-menu">
                <summary aria-label={lang(locale, 'Langue', 'اللغة', 'Language')}>
                  <span lang={locale}>{languageNames[locale]}</span>
                </summary>
                <ul>
                  {locales.map((option) => (
                    <li key={option}>
                      <Link
                        href={href(currentPath, option)}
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
            )}
          </div>
        </header>
        {local && (
          <div className="local-banner">
            <span className="status-dot" />
            {t.localBadge}
          </div>
        )}
        <FormFeedback
          sending={locale === 'ar' ? 'جارٍ الإرسال…' : locale === 'en' ? 'Sending…' : 'Envoi…'}
        />
        <main id="content">
          {auth && <AuthBrand locale={locale} />}
          {support && kind === 'seller' ? (
            <div className="support-band" role="status">
              <strong>{supportBand(locale, support.name, minutesLeft(support.endsAt))}</strong>
              <form action={exitActAsAction}>
                <input type="hidden" name="lang" value={locale} />
                <button className="button button--secondary" type="submit">
                  {lang(locale, 'Quitter le mode', 'الخروج من الوضع', 'Leave admin mode')}
                </button>
              </form>
            </div>
          ) : null}
          {bill && <BillBanner bill={bill} locale={locale} />}
          {children}
        </main>
      </div>
    </div>
  );
}

/** The seller's oldest unpaid bill: due date, or offers paused once it is late. */
function BillBanner({
  bill,
  locale,
}: {
  readonly bill: {
    readonly reference: string;
    readonly month: string;
    readonly totalMinor: number;
    readonly dueAt: string;
    readonly overdue: boolean;
  };
  readonly locale: Locale;
}) {
  const month = new Date(`${bill.month}-15T12:00:00Z`).toLocaleDateString(intlLocale(locale), {
    month: 'long',
    year: 'numeric',
  });
  const due = new Date(bill.dueAt).toLocaleDateString(intlLocale(locale), {
    day: 'numeric',
    month: 'long',
  });
  const days = Math.max(0, Math.ceil((Date.parse(bill.dueAt) - Date.now()) / 86_400_000));
  const amount = money(bill.totalMinor, locale);
  return (
    <div className={`bill-banner${bill.overdue ? ' bill-banner--late' : ''}`} role="status">
      <p>
        {bill.overdue
          ? lang(
              locale,
              `Relevé de ${month} (${amount}) en retard : vos offres sont en pause. Elles réapparaissent dès le paiement enregistré.`,
              `كشف ${month} (${amount}) متأخر: عروضك متوقفة. تعود فور تسجيل الدفع.`,
              `${month} statement (${amount}) is overdue: your offers are paused. They come back once the payment is recorded.`,
            )
          : `${lang(
              locale,
              `Relevé de ${month} (${amount}) à payer avant le ${due}.`,
              `كشف ${month} (${amount}) للدفع قبل ${due}.`,
              `${month} statement (${amount}) to pay before ${due}.`,
            )}${
              days <= 3
                ? ` ${lang(
                    locale,
                    `Sans paiement, vos offres seront mises en pause dans ${days} jour(s).`,
                    `بدون دفع ستتوقف عروضك بعد ${days} يوم.`,
                    `Without payment, your offers will be paused in ${days} day(s).`,
                  )}`
                : ''
            }`}
      </p>
      <Link className="button small" href={href('/billing', locale)}>
        {lang(locale, 'Voir le relevé', 'عرض الكشف', 'View statement')}
      </Link>
    </div>
  );
}
