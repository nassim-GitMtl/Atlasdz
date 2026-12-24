import { ownTracking, trackingLink, type CustomerOrder, type SellerOrder } from '@atlas/contracts';
import type { Logger } from 'pino';

import type { OrderConfirmationService } from '../commerce/order-confirmation.js';
import type { PasswordIdentityRepository } from '../identity/password/password-identity.js';
import {
  customerOrderPlacedMail,
  customerOrderStatusMail,
  newSellerOrderMail,
  NOTIFIED_STATUSES,
  sellerOrderCancelledMail,
  sellerOrderReminderMail,
  guestAccountMail,
  passwordResetMail,
  sellerReviewedMail,
  verifyEmailMail,
  type NotifiedStatus,
  offerDecisionMail,
  promotionMail,
  type PromotionNotice,
  billMail,
  type BillNotice,
  backInStockMail,
  cartReminderMail,
  dealsMail,
  lowStockMail,
  lateReturnMail,
  lateOrderTeamMail,
  sellerInvitationMail,
  teamTicketReplyMail,
  contactReplyMail,
} from './mail-templates.js';
import { deliver, type Mailer } from './mailer.js';

export const MARKETPLACE_NOTIFIER = Symbol('atlas.marketplace-notifier');

export interface MarketplaceLinks {
  /** Public HTTPS origin of Seller Center, used in seller emails. */
  readonly sellerWebOrigin: string | null;
  /** Public HTTPS origin of the shop, used in customer emails. */
  readonly customerWebOrigin?: string | null;
}

export const formatDzd = (minor: number) =>
  new Intl.NumberFormat('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    minor / 100,
  );
export const formatDate = (iso: string, locale: 'fr' | 'ar' | 'en') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Algiers',
  }).format(new Date(iso));

/** Best-effort transactional email. Never throws into the request that triggered it. */
export class MarketplaceNotifier {
  public constructor(
    private readonly identity: PasswordIdentityRepository,
    private readonly mailer: Mailer,
    private readonly logger: Logger,
    private readonly links: MarketplaceLinks,
    /** Builds the buyer's confirmation link (and texts it) for new live orders. */
    private readonly confirmations: OrderConfirmationService | null = null,
  ) {}

  public passwordReset(email: string, locale: 'fr' | 'ar' | 'en', link: string): void {
    deliver(this.mailer, this.logger, passwordResetMail(email, locale, link));
  }

  /** A seller owner invited a team member: a 7-day link to choose the password. */
  public sellerInvitation(
    email: string,
    locale: 'fr' | 'ar' | 'en',
    storeName: string,
    token: string,
  ): void {
    const link = `${this.links.sellerWebOrigin ?? ''}/reset-password?token=${token}&lang=${locale}&welcome=1`;
    deliver(this.mailer, this.logger, sellerInvitationMail(email, locale, storeName, link));
  }

  /** Guest checkout: the account exists; a 7-day link lets the buyer choose a password. */
  public guestAccount(
    email: string,
    locale: 'fr' | 'ar' | 'en',
    token: string,
    origin?: string | null,
  ): void {
    const base = origin ?? this.links.customerWebOrigin ?? '';
    deliver(
      this.mailer,
      this.logger,
      guestAccountMail(
        email,
        locale,
        `${base}/reset-password?token=${token}&lang=${locale}&welcome=1`,
      ),
    );
  }

  public sellerReviewed(sellerId: string, approved: boolean, reason: string | null): void {
    void this.identity
      .sellerContacts([sellerId])
      .then((contacts) => {
        for (const contact of contacts) {
          deliver(
            this.mailer,
            this.logger,
            sellerReviewedMail(contact.email, contact.locale, approved, contact.name, reason),
          );
        }
      })
      .catch(() =>
        this.logger.warn({ code: 'MAIL_LOOKUP_FAILED' }, 'seller contact lookup failed'),
      );
  }

  private shopLink(path: string, locale: 'fr' | 'ar' | 'en'): string {
    return `${this.links.customerWebOrigin ?? ''}${path}?lang=${locale}`;
  }

  /** Sends a verification link unless the address is already verified. */
  public emailVerification(userId: string, origin?: string | null): void {
    void this.identity
      .createEmailVerification(userId)
      .then((created) => {
        if (created === null) return;
        const base = origin ?? this.links.customerWebOrigin ?? '';
        deliver(
          this.mailer,
          this.logger,
          verifyEmailMail(
            created.email,
            created.locale,
            `${base}/verify-email?token=${created.token}&lang=${created.locale}`,
          ),
        );
      })
      .catch(() => this.logger.warn({ code: 'MAIL_LOOKUP_FAILED' }, 'verification email failed'));
  }

  private sellerLink(sellerOrderId: string, locale: 'fr' | 'ar' | 'en'): string {
    return this.links.sellerWebOrigin
      ? `${this.links.sellerWebOrigin}/orders/${sellerOrderId}?lang=${locale}`
      : `/orders/${sellerOrderId}`;
  }

  private async sellerContact(sellerId: string) {
    return (await this.identity.sellerContacts([sellerId])).find(
      (contact) => contact.sellerId === sellerId,
    );
  }

  // The methods below are awaited by the outbox dispatcher: a failure is retried there
  // (with backoff) instead of being lost, and stays visible until it succeeds.

  /** The Atlas team answered or wrote to the shop (« Aide Atlas », owner 2026-12-22). */
  public async teamTicketReply(sellerId: string, ticketId: string, subject: string) {
    const contact = await this.sellerContact(sellerId);
    if (!contact) return;
    const link = `${this.links.sellerWebOrigin ?? ''}/help/${ticketId}?lang=${contact.locale}`;
    deliver(
      this.mailer,
      this.logger,
      teamTicketReplyMail(contact.email, contact.locale, subject, link),
    );
  }

  /** The team answered a customer's « Contactez-nous » message: a link to read it. */
  public async contactReply(customerId: string, ticketId: string, subject: string) {
    const contact = await this.identity.mailAddressForUser(customerId);
    if (contact === null) return;
    deliver(
      this.mailer,
      this.logger,
      contactReplyMail(
        contact.email,
        contact.locale,
        subject,
        this.shopLink(`/contact/${ticketId}`, contact.locale),
      ),
    );
  }

  /** The seller learns about a new order and its acceptance deadline. */
  public async newSellerOrder(order: SellerOrder): Promise<void> {
    const contact = await this.sellerContact(order.snapshot.sellerId);
    if (!contact) return;
    await this.mailer.send(
      newSellerOrderMail(
        contact.email,
        contact.locale,
        this.sellerLink(order.id, contact.locale),
        formatDzd(order.snapshot.totalMinor),
        formatDate(order.acceptanceDeadline, contact.locale),
      ),
    );
  }

  /** One reminder when an order still waits for the seller's answer. */
  public async sellerOrderReminder(order: SellerOrder): Promise<void> {
    const contact = await this.sellerContact(order.snapshot.sellerId);
    if (!contact) return;
    await this.mailer.send(
      sellerOrderReminderMail(
        contact.email,
        contact.locale,
        this.sellerLink(order.id, contact.locale),
        formatDzd(order.snapshot.totalMinor),
        formatDate(order.acceptanceDeadline, contact.locale),
      ),
    );
  }

  /** The team: an order a shop has not answered since the day before, with its number to call. */
  public async lateOrderForTeam(
    emails: readonly string[],
    order: SellerOrder,
    phone: string | null,
  ): Promise<void> {
    const origin = this.links.sellerWebOrigin ?? '';
    for (const email of emails)
      deliver(
        this.mailer,
        this.logger,
        lateOrderTeamMail(email, {
          shop: order.snapshot.sellerName,
          phone,
          ref: order.id.slice(0, 8).toUpperCase(),
          totalDzd: formatDzd(order.snapshot.totalMinor),
          deadline: formatDate(order.acceptanceDeadline, 'fr'),
          link: `${origin}/admin/orders/${order.id}?lang=fr`,
        }),
      );
  }

  /** Staff approved (reason null) or refused one of the seller's offers. */
  public async offerDecision(
    sellerId: string,
    offerId: string,
    title: { readonly fr: string; readonly ar: string; readonly en?: string | null },
    reason: string | null,
  ): Promise<void> {
    const contact = await this.sellerContact(sellerId);
    if (!contact) return;
    const link = this.links.sellerWebOrigin
      ? `${this.links.sellerWebOrigin}/offers/${offerId}?lang=${contact.locale}`
      : `/offers/${offerId}`;
    await this.mailer.send(
      offerDecisionMail(
        contact.email,
        contact.locale,
        link,
        contact.locale === 'ar'
          ? title.ar
          : contact.locale === 'en'
            ? (title.en ?? title.fr)
            : title.fr,
        reason,
      ),
    );
  }

  /** A bill is ready, due in 3 days, overdue (offers paused) or paid ("Abonnement et factures"). */
  public async billNotice(sellerId: string, event: string, notice: BillNotice): Promise<void> {
    const contact = await this.sellerContact(sellerId);
    if (!contact) return;
    const link = this.links.sellerWebOrigin
      ? `${this.links.sellerWebOrigin}/billing?lang=${contact.locale}`
      : '/billing';
    const mail = billMail(contact.email, contact.locale, event, link, notice);
    if (mail) await this.mailer.send(mail);
  }

  /** A promotion started, was refused, paused, ends tomorrow or ended ("Mettre en avant"). */
  public async promotionNotice(
    sellerId: string,
    event: string,
    notice: Omit<PromotionNotice, 'title'> & {
      readonly title: {
        readonly fr: string;
        readonly ar: string;
        readonly en?: string | null;
      } | null;
    },
  ): Promise<void> {
    const contact = await this.sellerContact(sellerId);
    if (!contact) return;
    const link = this.links.sellerWebOrigin
      ? `${this.links.sellerWebOrigin}/promote?lang=${contact.locale}`
      : '/promote';
    const title = notice.title
      ? contact.locale === 'ar'
        ? notice.title.ar
        : contact.locale === 'en'
          ? (notice.title.en ?? notice.title.fr)
          : notice.title.fr
      : null;
    const mail = promotionMail(contact.email, contact.locale, event, link, { ...notice, title });
    if (mail) await this.mailer.send(mail);
  }

  /** The buyer cancelled: the seller must not prepare or ship it. */
  public async sellerOrderCancelled(order: SellerOrder): Promise<void> {
    const contact = await this.sellerContact(order.snapshot.sellerId);
    if (!contact) return;
    await this.mailer.send(
      sellerOrderCancelledMail(
        contact.email,
        contact.locale,
        this.sellerLink(order.id, contact.locale),
      ),
    );
  }

  /** The buyer's confirmation, listing every seller of the order. */
  /** A product the customer waited for is back in stock. */
  public async backInStock(
    customerId: string,
    product: { readonly slug: string; readonly title: { fr: string; ar: string; en?: string } },
  ): Promise<void> {
    const contact = await this.identity.mailAddressForUser(customerId);
    if (contact === null) return;
    const title =
      contact.locale === 'ar'
        ? product.title.ar
        : contact.locale === 'en'
          ? (product.title.en ?? product.title.fr)
          : product.title.fr;
    await this.mailer.send(
      backInStockMail(
        contact.email,
        contact.locale,
        title,
        this.shopLink(`/product/${product.slug}`, contact.locale),
      ),
    );
  }

  /** Offers that fell to the shop's low-stock threshold (owner, 2026-12-18): one e-mail. */
  public async lateReturn(
    sellerId: string,
    parcel: { readonly id: string; readonly carrier: string; readonly days: number },
  ): Promise<void> {
    const contact = await this.sellerContact(sellerId);
    if (!contact) return;
    await this.mailer.send(
      lateReturnMail(
        contact.email,
        contact.locale,
        { ...parcel, ref: parcel.id.slice(0, 8).toUpperCase() },
        this.sellerLink(parcel.id, contact.locale),
      ),
    );
  }

  public async lowStock(
    sellerId: string,
    items: readonly {
      readonly title: { readonly fr: string; readonly ar: string; readonly en: string | null };
      readonly variant: string | null;
      readonly left: number;
    }[],
  ): Promise<void> {
    const contact = await this.sellerContact(sellerId);
    if (!contact) return;
    const name = (item: (typeof items)[number]) => {
      const title =
        contact.locale === 'ar'
          ? item.title.ar
          : contact.locale === 'en'
            ? (item.title.en ?? item.title.fr)
            : item.title.fr;
      return item.variant ? `${title} (${item.variant})` : title;
    };
    const link = this.links.sellerWebOrigin
      ? `${this.links.sellerWebOrigin}/offers?view=low&lang=${contact.locale}`
      : '/offers?view=low';
    await this.mailer.send(
      lowStockMail(
        contact.email,
        contact.locale,
        items.map((item) => ({ title: name(item), left: item.left })),
        link,
      ),
    );
  }

  /**
   * « Bons plans » sent by Atlas DZ (owner, 2026-12-20): one e-mail to each client on the
   * deals list, in their language, with the link and how to leave the list.
   */
  public async dealsAnnouncement(
    customerIds: readonly string[],
    title: { fr: string; ar: string; en: string },
    body: { fr: string; ar: string; en: string },
    path: string | null,
  ): Promise<void> {
    for (const customerId of customerIds) {
      const contact = await this.identity.mailAddressForUser(customerId);
      if (contact === null) continue;
      await this.mailer
        .send(
          dealsMail(
            contact.email,
            contact.locale,
            title[contact.locale],
            body[contact.locale],
            this.shopLink(path ?? '/', contact.locale),
            this.shopLink('/account', contact.locale),
          ),
        )
        .catch(() => this.logger.warn({ code: 'DEALS_MAIL_FAILED' }, 'deals e-mail failed'));
    }
  }

  /** A cart that waited 24 hours (owner, 2026-12-18): one e-mail, with how to stop them. */
  public async cartReminder(customerId: string, items: number): Promise<void> {
    const contact = await this.identity.mailAddressForUser(customerId);
    if (contact === null) return;
    await this.mailer.send(
      cartReminderMail(
        contact.email,
        contact.locale,
        items,
        this.shopLink('/cart', contact.locale),
        this.shopLink('/account', contact.locale),
      ),
    );
  }

  public async customerOrderPlaced(order: CustomerOrder, customerId: string): Promise<void> {
    const contact = await this.identity.mailAddressForUser(customerId);
    // Texted to the delivery phone once (when a gateway exists), and put in the email; only
    // for orders that wait for the client's confirmation (off since 2026-12-20).
    const waits = order.sellerOrders.some((sellerOrder) => sellerOrder.customerConfirmation);
    const confirmLink =
      this.confirmations === null || !waits
        ? null
        : await this.confirmations.prepare(
            order.id,
            order.quote.deliveryContact?.phone ?? null,
            contact?.locale ?? 'fr',
            formatDzd(order.quote.totalMinor),
          );
    if (contact === null) return;
    await this.mailer.send(
      customerOrderPlacedMail(
        contact.email,
        contact.locale,
        this.shopLink(`/orders/${order.id}`, contact.locale),
        formatDzd(order.quote.totalMinor),
        order.sellerOrders.map((sellerOrder) => sellerOrder.snapshot.sellerName),
        confirmLink,
      ),
    );
  }

  /**
   * Buyer emails for seller-driven status changes (accepted, shipped, delivered…). `status` is
   * the one the event recorded: the order may have moved on before the email is sent.
   */
  public async customerOrderStatus(order: SellerOrder, eventStatus: string): Promise<void> {
    if (!(NOTIFIED_STATUSES as readonly string[]).includes(eventStatus)) return;
    const status = eventStatus as NotifiedStatus;
    const contact = await this.identity.customerForSellerOrder(order.id);
    if (contact === null) return;
    await this.mailer.send(
      customerOrderStatusMail(
        contact.email,
        contact.locale,
        status,
        order.snapshot.sellerName,
        this.shopLink(`/orders/${contact.orderId}`, contact.locale),
        (status === 'SHIPPED' || status === 'TRACKING_CHANGED') && order.shipment
          ? {
              carrier: order.shipment.carrier,
              trackingReference: ownTracking(order.id, order.shipment),
              url:
                trackingLink(order.shipment.carrier, order.shipment.trackingReference, order.id)
                  ?.url ?? null,
            }
          : null,
      ),
    );
  }

  /** Awaited by the outbox dispatcher so a failed lookup is retried. */
  public async sellerOrderExpired(sellerOrderId: string): Promise<void> {
    const contact = await this.identity.customerForSellerOrder(sellerOrderId);
    if (contact === null) return;
    await this.mailer.send(
      customerOrderStatusMail(
        contact.email,
        contact.locale,
        'EXPIRED',
        contact.sellerName,
        this.shopLink(`/orders/${contact.orderId}`, contact.locale),
        null,
      ),
    );
  }
}
