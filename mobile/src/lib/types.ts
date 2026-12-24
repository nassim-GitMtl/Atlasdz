import type { ProductSubmission } from '../../../packages/contracts/src/catalog';

// API shapes come straight from the shared contracts package (type-only: nothing is bundled),
// so the app and the API cannot drift apart silently.
export type {
  CatalogEntry,
  CatalogProduct,
  CatalogProductList,
  CatalogSeller,
  ProductQuestionList,
  ProductSpecKey,
  ProductSubmission,
  SellerLegal,
  SellerQuestion,
  StockAlertList,
  SellerOffer,
} from '../../../packages/contracts/src/catalog';
export type { CartLine, CustomerCart } from '../../../packages/contracts/src/cart';
export type { ShopProfile } from '../../../packages/contracts/src/shop-profile';
export type {
  DeliveryDestination,
  DeliveryFees,
  SellerDeliveryRate,
  ShopDesks,
  Desk,
} from '../../../packages/contracts/src/delivery';
export type {
  CheckoutQuote,
  CustomerOrder,
  DeliveryContact,
  SellerCoupon,
  CarrierChoice,
  SellerCarriers,
  SellerOrder,
  SellerOrderNote,
  ShopOrderSource,
  OrderEditReason,
  CreateShopOrderInput,
  EditSellerOrderInput,
  ShippingOffice,
} from '../../../packages/contracts/src/orders';
export type {
  NotificationPage,
  OrderNotification,
} from '../../../packages/contracts/src/notifications';
export type {
  MessageInbox,
  SupportCase,
  SupportDetail,
} from '../../../packages/contracts/src/support';
export type {
  Promotion as AdPromotion,
  SellerBilling,
  Statement,
  StatementLine,
} from '../../../packages/contracts/src/billing';
export type {
  CatalogCategoryList,
  OfferPromotion,
  Preorder,
} from '../../../packages/contracts/src/catalog';
export type {
  OrderReviews,
  OwnReview,
  PublicReview,
  ReviewPage,
  ReviewSummary,
  SellerReview,
  SellerReviewPage,
} from '../../../packages/contracts/src/reviews';

export type CatalogCategory = ProductSubmission['category'];
export type Locale = 'fr' | 'ar' | 'en';
export type Localized = {
  readonly fr: string;
  readonly ar: string;
  readonly en?: string | undefined;
};

export type LoginResult =
  | {
      status: 'AUTHENTICATED';
      accessToken: string;
      expiresAt: string;
      actorType: string;
      spaces?: string[];
    }
  /** One account can shop, sell and work for Atlas: the sign-in names its space. */
  | { status: 'SPACE_REQUIRED'; spaces: string[] }
  | { status: 'SPACE_UNAVAILABLE'; spaces: string[] }
  | { status: 'MFA_REQUIRED' }
  | { status: 'INVALID_CREDENTIALS' }
  | { status: 'MFA_ENROLLMENT_REQUIRED'; secret: string; otpauthUri: string };

export interface Account {
  readonly email: string;
  readonly locale: Locale;
  readonly emailVerified: boolean;
  /** Ordered without an account, no password yet (owner, 2026-12-18). */
  readonly guest?: boolean;
}

export interface SellerAccount {
  readonly sellerId: string;
  readonly status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  /** The shop's public address (/store/<slug>), for « Voir ma boutique ». */
  readonly slug?: string | null;
  /** End of the holiday while the shop is closed; null when open. */
  readonly holidayUntil?: string | null;
  /** Square store logo (`/media/<id>.webp`), or null. */
  readonly logoUrl?: string | null;
  /** OWNER manages the shop; STAFF (team member) handles orders, delivery and support. */
  readonly role?: 'OWNER' | 'STAFF' | null;
}

export interface PhoneStatus {
  readonly required: boolean;
  readonly phone: string | null;
  readonly verified: boolean;
}

export interface CustomerSignal {
  readonly phoneVerified: boolean;
  /** False for guest orders until the buyer opens the emailed link. */
  readonly emailVerified?: boolean;
  readonly deliveryPhoneVerified: boolean;
  readonly deliveredOrders: number;
  readonly failedDeliveries: number;
  /** Last 90 days, account or delivery phone (2026-12-20); absent on an older API. */
  readonly recentFailedDeliveries?: number;
  readonly cancelledOrders: number;
  readonly accountAgeDays: number;
  /** Live orders: the buyer's answer to the confirmation link (null answer: none yet). */
  readonly buyerConfirmation?: {
    readonly answer: 'CONFIRMED' | 'DISOWNED' | null;
    readonly answeredAt: string | null;
    readonly smsSent: boolean;
  } | null;
}

export interface SessionSummary {
  readonly id: string;
  readonly deviceLabel: string | null;
  readonly issuedAt: string;
  readonly lastSeenAt: string | null;
  readonly current: boolean;
}
export type {
  TeamTicket,
  TeamTicketDetail,
  TeamTicketList,
  TeamTicketStatus,
  TeamTicketTopic,
} from '../../../packages/contracts/src/team-tickets';
export type {
  FailureReason,
  ParcelReturn,
  ParcelReturnList,
  ReturnView,
} from '../../../packages/contracts/src/returns';
export type {
  Accounts,
  AccountsProduct,
  Expense,
  ExpenseCategory,
  OfferCost,
} from '../../../packages/contracts/src/accounts';
