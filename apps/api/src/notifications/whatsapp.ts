import type { Pool } from 'pg';

type Logger = {
  warn: (data: Record<string, unknown>, message: string) => void;
};

export type WhatsAppTemplate = 'atlas_order_update' | 'atlas_shop_message' | 'atlas_new_order';

/** Sends one template message; returns the provider's message id. */
export type WhatsAppTransport = (message: {
  to: string;
  template: WhatsAppTemplate;
  language: 'fr' | 'ar';
  params: readonly string[];
}) => Promise<string>;

/** Meta WhatsApp Cloud API (template messages; Meta must approve both templates first). */
export function metaTransport(token: string, phoneNumberId: string): WhatsAppTransport {
  return async ({ to, template, language, params }) => {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: to.slice(1),
          type: 'template',
          template: {
            name: template,
            language: { code: language },
            components: [
              { type: 'body', parameters: params.map((text) => ({ type: 'text', text })) },
            ],
          },
        }),
      },
    );
    const data = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { message?: string };
    } | null;
    if (!response.ok) throw new Error(data?.error?.message ?? `HTTP ${response.status}`);
    return data?.messages?.[0]?.id ?? 'unknown';
  };
}

/** An Algerian mobile in international form (+213…), or null. */
export function algerianMobile(raw: string): string | null {
  const digits = raw.replace(/[\s.()-]/g, '');
  const local = digits.startsWith('+213')
    ? digits.slice(4)
    : digits.startsWith('00213')
      ? digits.slice(5)
      : digits.startsWith('0')
        ? digits.slice(1)
        : digits.startsWith('213') && digits.length === 12
          ? digits.slice(3)
          : digits;
  return /^[5-7][0-9]{8}$/.test(local) ? `+213${local}` : null;
}

const STEP_WORDS: Record<string, readonly [fr: string, ar: string]> = {
  AWAITING_SELLER: ['envoyée à la boutique', 'أُرسل إلى المتجر'],
  ACCEPTED: ['acceptée par la boutique', 'قبله المتجر'],
  SHIPPED: ['expédiée', 'تم شحنه'],
  DELIVERY_REPORTED: ['livrée — confirmez la réception', 'تم تسليمه — أكّد الاستلام'],
  DELIVERED: ['livrée, merci !', 'تم تسليمه، شكرًا!'],
  DELIVERY_FAILED: ['non livrée (échec de livraison)', 'لم يُسلَّم (فشل التوصيل)'],
  REJECTED: ['refusée par la boutique', 'رفضه المتجر'],
  CANCELLED: ['annulée', 'أُلغي'],
  EXPIRED: ['sans réponse de la boutique (annulée)', 'دون رد من المتجر (أُلغي)'],
};
/** Statuses worth a WhatsApp message: the simple steps and problems (not « en préparation »). */
export const WHATSAPP_STATUSES = new Set(Object.keys(STEP_WORDS));

/**
 * WhatsApp updates (owner, 2026-12-10) for customers who agreed: each simple step of their
 * order and each message from the shop. One record per event (`dedup_key`). Without a
 * transport (no Meta keys) or for test orders, the message is only logged, never sent.
 */
export class WhatsAppNotifier {
  public constructor(
    private readonly pool: Pool,
    private readonly transport: WhatsAppTransport | null,
    private readonly shopUrl: string,
    private readonly logger: Logger,
    /** Seller Center origin, for the link in the shop's new-order message. */
    private readonly sellerUrl: string | null = null,
  ) {}

  /**
   * New order (owner, 2026-12-17): the shop gets a WhatsApp message from the Atlas DZ number,
   * on its WhatsApp number or else its first phone, in its owner's language.
   */
  public async newShopOrder(sellerOrderId: string) {
    const row = await this.pool.query<{
      phone: string | null;
      locale: string | null;
      total_minor: string | null;
      live: boolean;
    }>(
      `SELECT COALESCE(NULLIF(s.whatsapp_phone, ''), NULLIF(s.phone_1, '')) AS phone,
         (SELECT u.preferred_locale FROM identity.user_role_assignments a
            JOIN identity.users u ON u.id = a.user_id
          WHERE a.scope_type = 'SELLER' AND a.scope_id = s.id AND a.revoked_at IS NULL
          ORDER BY a.valid_from LIMIT 1) AS locale,
         so.snapshot->>'totalMinor' AS total_minor,
         o.payment_state = 'CASH_ON_DELIVERY' AS live
       FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       JOIN sellers.sellers s ON s.id = so.seller_id
       WHERE so.id = $1 AND so.status = 'AWAITING_SELLER'`,
      [sellerOrderId],
    );
    const found = row.rows[0];
    const phone = found?.phone ? algerianMobile(found.phone) : null;
    if (!found || !phone) return;
    const language = found.locale === 'ar' ? ('ar' as const) : ('fr' as const);
    const total = Math.round(Number(found.total_minor ?? 0) / 100).toLocaleString('fr-FR');
    const link = this.sellerUrl
      ? `${this.sellerUrl}/orders/${sellerOrderId}?lang=${language}`
      : `/orders/${sellerOrderId}`;
    await this.deliver(
      `shop-order:${sellerOrderId}`,
      { user_id: null, phone, language, live: found.live },
      sellerOrderId,
      'atlas_new_order',
      [sellerOrderId.slice(0, 8).toUpperCase(), `${total} DA`, link],
    );
  }

  /** The order's customer, phone, language and shop, if they agreed to WhatsApp updates. */
  private async recipient(sellerOrderId: string) {
    const row = await this.pool.query<{
      user_id: string;
      phone: string | null;
      locale: string | null;
      seller_name: string;
      order_id: string;
      live: boolean;
    }>(
      `SELECT o.customer_id AS user_id, q.snapshot->'deliveryContact'->>'phone' AS phone,
         u.preferred_locale AS locale, so.snapshot->>'sellerName' AS seller_name,
         so.order_id, o.payment_state = 'CASH_ON_DELIVERY' AS live
       FROM commerce.seller_orders so
       JOIN commerce.orders o ON o.id = so.order_id
       LEFT JOIN commerce.checkout_quotes q ON q.id = o.quote_id
       JOIN identity.users u ON u.id = o.customer_id
       JOIN commerce.whatsapp_consents c ON c.user_id = o.customer_id AND c.opted_in
       WHERE so.id = $1`,
      [sellerOrderId],
    );
    const found = row.rows[0];
    const phone = found?.phone ? algerianMobile(found.phone) : null;
    if (!found || !phone) return null;
    return { ...found, phone, language: found.locale === 'ar' ? ('ar' as const) : ('fr' as const) };
  }

  /** A step of the order changed. */
  public async orderStep(sellerOrderId: string, status: string) {
    if (!WHATSAPP_STATUSES.has(status)) return;
    const to = await this.recipient(sellerOrderId);
    if (!to) return;
    const words = STEP_WORDS[status] as readonly [string, string];
    await this.deliver(
      `order:${sellerOrderId}:${status}`,
      to,
      sellerOrderId,
      'atlas_order_update',
      [
        sellerOrderId.slice(0, 8).toUpperCase(),
        to.seller_name,
        to.language === 'ar' ? words[1] : words[0],
        `${this.shopUrl}/orders/${to.order_id}?lang=${to.language}`,
      ],
    );
  }

  /** The shop wrote on the order's thread. */
  public async shopMessage(sellerOrderId: string, version: number, body: string) {
    const to = await this.recipient(sellerOrderId);
    if (!to) return;
    const preview = body.length > 300 ? `${body.slice(0, 297)}…` : body;
    await this.deliver(
      `message:${sellerOrderId}:${version}`,
      to,
      sellerOrderId,
      'atlas_shop_message',
      [
        to.seller_name,
        sellerOrderId.slice(0, 8).toUpperCase(),
        preview.replace(/\s+/g, ' '),
        `${this.shopUrl}/messages/${sellerOrderId}?lang=${to.language}`,
      ],
    );
  }

  private async deliver(
    dedupKey: string,
    to: { user_id: string | null; phone: string; language: 'fr' | 'ar'; live: boolean },
    sellerOrderId: string,
    template: WhatsAppTemplate,
    params: string[],
  ) {
    const reason = !this.transport
      ? 'WhatsApp not configured (log only)'
      : !to.live
        ? 'Test order (log only)'
        : null;
    // Successful and log-only messages stay deduplicated. Failed sends can retry with the
    // current recipient/consent and template parameters supplied by the caller.
    const claimed = await this.pool.query<{ id: string }>(
      `INSERT INTO platform.whatsapp_messages (dedup_key, user_id, seller_order_id, to_phone,
         template, language, params, status, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (dedup_key) DO UPDATE
         SET to_phone = EXCLUDED.to_phone, language = EXCLUDED.language,
             params = EXCLUDED.params, status = EXCLUDED.status, note = EXCLUDED.note
         WHERE platform.whatsapp_messages.status = 'FAILED'
       RETURNING id`,
      [
        dedupKey,
        to.user_id,
        sellerOrderId,
        to.phone,
        template,
        to.language,
        JSON.stringify(params),
        reason ? 'LOGGED' : 'FAILED',
        reason ?? 'Sending',
      ],
    );
    const id = claimed.rows[0]?.id;
    if (!id || reason || !this.transport) return;
    try {
      const providerId = await this.transport({
        to: to.phone,
        template,
        language: to.language,
        params,
      });
      await this.pool.query(
        `UPDATE platform.whatsapp_messages SET status = 'SENT', note = NULL, provider_id = $2
         WHERE id = $1`,
        [id, providerId],
      );
    } catch (error) {
      await this.pool.query(`UPDATE platform.whatsapp_messages SET note = $2 WHERE id = $1`, [
        id,
        String((error as Error).message ?? error).slice(0, 500),
      ]);
      this.logger.warn({ code: 'WHATSAPP_SEND_FAILED', template }, 'whatsapp send failed');
      throw new Error('WHATSAPP_SEND_FAILED', { cause: error });
    }
  }
}

/** From the environment: WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID, else log only. */
export function whatsAppFromEnv(
  pool: Pool,
  logger: Logger,
  env: NodeJS.ProcessEnv = process.env,
): WhatsAppNotifier {
  const token = env['WHATSAPP_ACCESS_TOKEN'];
  const phone = env['WHATSAPP_PHONE_NUMBER_ID'];
  return new WhatsAppNotifier(
    pool,
    token && phone ? metaTransport(token, phone) : null,
    (env['CUSTOMER_WEB_ORIGIN'] ?? 'https://atlas.dz').replace(/\/$/, ''),
    logger,
    env['SELLER_WEB_ORIGIN']?.replace(/\/$/, '') ?? null,
  );
}
