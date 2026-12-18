import type { Pool } from 'pg';
import type { Logger } from 'pino';

import { formatDzd as dzd } from './marketplace-notifier.js';

/** A line in the three languages (English falls back to French when absent). */
export interface Text3 {
  readonly fr: string;
  readonly ar: string;
  readonly en: string;
}
export type InboxKind =
  'MESSAGE' | 'CART' | 'BACK_IN_STOCK' | 'NEW_FROM_SHOP' | 'PRICE_DROP' | 'ANNOUNCEMENT';
interface Line {
  readonly customerId: string;
  readonly kind: InboxKind;
  readonly title: Text3;
  readonly body: Text3;
  readonly path: string | null;
}
type Title = { readonly fr: string; readonly ar: string; readonly en?: string | null | undefined };
const three = (title: Title): Text3 => ({ fr: title.fr, ar: title.ar, en: title.en ?? title.fr });

/** A followed shop's new product: who was told (at most once a day per shop) and what. */
export interface FollowedShopNews {
  readonly customerIds: readonly string[];
  readonly shop: string;
  readonly slug: string;
  readonly title: Text3;
}
/** A product of a client's list now costs at least 5 % less than the price they last saw. */
export interface PriceDrop {
  readonly customerId: string;
  readonly slug: string;
  readonly title: Text3;
  readonly wasMinor: number;
  readonly nowMinor: number;
}

/** Where an Atlas DZ announcement may lead: a product, a shop, the flash sales or the cart. */
export function announcementPath(path: unknown): string | null | undefined {
  if (path === null || path === undefined || path === '') return null;
  if (typeof path !== 'string') return undefined;
  if (path === '/flash' || path === '/cart') return path;
  return /^\/(product|store)\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path) && path.length <= 200
    ? path
    : undefined;
}

/**
 * The clients' in-app notifications (owner, 2026-12-18), next to the order updates: written in
 * the three languages with the app path each opens. Shop and order messages are added by the
 * database as they are written. Recording never fails the caller: a refused write is logged.
 */
export class CustomerInbox {
  public constructor(
    private readonly pool: Pool,
    private readonly logger: Logger,
  ) {}

  private async add(lines: readonly Line[]): Promise<void> {
    if (lines.length === 0) return;
    try {
      await this.pool.query(
        `INSERT INTO commerce.customer_inbox (customer_id, kind, title, body, path)
         SELECT x.customer_id, x.kind, x.title, x.body, x.path
         FROM jsonb_to_recordset($1::jsonb)
           AS x(customer_id uuid, kind text, title jsonb, body jsonb, path text)`,
        [
          JSON.stringify(
            lines.map((line) => ({
              customer_id: line.customerId,
              kind: line.kind,
              title: line.title,
              body: line.body,
              path: line.path,
            })),
          ),
        ],
      );
    } catch {
      this.logger.warn({ code: 'INBOX_WRITE_FAILED' }, 'in-app notifications not recorded');
    }
  }

  public async backInStock(customerId: string, product: { slug: string; title: Title }) {
    await this.add([
      {
        customerId,
        kind: 'BACK_IN_STOCK',
        title: { fr: 'De retour en stock', ar: 'عاد إلى المخزون', en: 'Back in stock' },
        body: three(product.title),
        path: `/product/${product.slug}`,
      },
    ]);
  }

  public async cartReminder(customerId: string, items: number) {
    await this.add([
      {
        customerId,
        kind: 'CART',
        title: {
          fr: 'Votre panier vous attend',
          ar: 'سلّتك في انتظارك',
          en: 'Your cart is waiting',
        },
        body:
          items === 1
            ? {
                fr: '1 article est toujours dans votre panier.',
                ar: 'منتج واحد ما زال في سلّتك.',
                en: '1 item is still in your cart.',
              }
            : {
                fr: `${items} articles sont toujours dans votre panier.`,
                ar: `${items} منتجات ما زالت في سلّتك.`,
                en: `${items} items are still in your cart.`,
              },
        path: '/cart',
      },
    ]);
  }

  /**
   * A followed shop put a new product online (offer live, created in the last 7 days): each
   * follower not told about this shop in the last day is claimed and told. Null when nobody is.
   */
  public async newFromFollowedShop(offerId: string): Promise<FollowedShopNews | null> {
    let rows: {
      customer_id: string;
      shop: string;
      slug: string;
      fr: string;
      ar: string;
      en: string | null;
    }[];
    try {
      const result = await this.pool.query<(typeof rows)[number]>(
        `WITH offer AS (
           SELECT o.seller_id, p.slug, p.title_fr, p.title_ar, p.title_en, s.name AS shop
           FROM offers.offers o JOIN catalog.products p ON p.id = o.product_id
           JOIN sellers.sellers s ON s.id = o.seller_id
           WHERE o.id = $1 AND o.status = 'APPROVED' AND s.status = 'APPROVED'
             AND o.created_at > clock_timestamp() - interval '7 days'),
         claimed AS (
           UPDATE commerce.shop_follows sf SET pushed_at = clock_timestamp() FROM offer
           WHERE sf.seller_id = offer.seller_id
             AND (sf.pushed_at IS NULL OR sf.pushed_at < clock_timestamp() - interval '1 day')
           RETURNING sf.customer_id)
         SELECT claimed.customer_id, offer.shop, offer.slug, offer.title_fr AS fr,
           offer.title_ar AS ar, offer.title_en AS en
         FROM claimed CROSS JOIN offer`,
        [offerId],
      );
      rows = result.rows;
    } catch {
      this.logger.warn({ code: 'INBOX_WRITE_FAILED' }, 'followed shop news not recorded');
      return null;
    }
    const first = rows[0];
    if (!first) return null;
    const news: FollowedShopNews = {
      customerIds: rows.map((row) => row.customer_id),
      shop: first.shop,
      slug: first.slug,
      title: three(first),
    };
    await this.add(
      news.customerIds.map((customerId) => ({
        customerId,
        kind: 'NEW_FROM_SHOP',
        title: {
          fr: `Nouveauté chez ${news.shop}`,
          ar: `جديد لدى ${news.shop}`,
          en: `New at ${news.shop}`,
        },
        body: news.title,
        path: `/product/${news.slug}`,
      })),
    );
    return news;
  }

  /**
   * An offer changed: clients with its product in one of their lists hear of a price at least
   * 5 % below the one they last saw (which becomes the new mark, so each drop is told once).
   */
  public async priceDrops(offerId: string): Promise<readonly PriceDrop[]> {
    let drops: PriceDrop[];
    try {
      const result = await this.pool.query<{
        customer_id: string;
        slug: string;
        fr: string;
        ar: string;
        en: string | null;
        was: number;
        now: number;
      }>(
        `WITH product AS (
           SELECT p.id, p.slug, p.title_fr, p.title_ar, p.title_en,
             commerce.product_price_now(p.id) AS price
           FROM offers.offers o JOIN catalog.products p ON p.id = o.product_id
           WHERE o.id = $1)
         UPDATE commerce.price_marks m SET price_minor = product.price,
           marked_at = clock_timestamp()
         FROM product, commerce.price_marks old
         WHERE m.product_id = product.id AND old.customer_id = m.customer_id
           AND old.product_id = m.product_id AND product.price IS NOT NULL
           AND product.price * 100 <= m.price_minor * 95
           AND EXISTS (SELECT 1 FROM commerce.wishlist_items i
             JOIN commerce.wishlists w ON w.id = i.wishlist_id
             WHERE w.customer_id = m.customer_id AND i.product_id = m.product_id)
         RETURNING m.customer_id, product.slug, product.title_fr AS fr, product.title_ar AS ar,
           product.title_en AS en, old.price_minor AS was, product.price AS now`,
        [offerId],
      );
      drops = result.rows.map((row) => ({
        customerId: row.customer_id,
        slug: row.slug,
        title: three(row),
        wasMinor: Number(row.was),
        nowMinor: Number(row.now),
      }));
    } catch {
      this.logger.warn({ code: 'INBOX_WRITE_FAILED' }, 'price drops not checked');
      return [];
    }
    await this.add(
      drops.map((drop) => ({
        customerId: drop.customerId,
        kind: 'PRICE_DROP',
        title: { fr: 'Baisse de prix', ar: 'انخفاض السعر', en: 'Price drop' },
        body: {
          fr: `${drop.title.fr} : ${dzd(drop.nowMinor)} DA au lieu de ${dzd(drop.wasMinor)} DA`,
          ar: `${drop.title.ar}: ${dzd(drop.nowMinor)} دج بدلًا من ${dzd(drop.wasMinor)} دج`,
          en: `${drop.title.en}: ${dzd(drop.nowMinor)} DZD instead of ${dzd(drop.wasMinor)} DZD`,
        },
        path: `/product/${drop.slug}`,
      })),
    );
    return drops;
  }
}
