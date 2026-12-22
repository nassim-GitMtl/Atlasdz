import { remainingToCollectMinor, type SellerOrder } from '@atlas/contracts';
import { lang, localized, money, type Locale, withPack, withVariant } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';

const daysLabel = (days: { min: number; max: number }, locale: Locale) =>
  days.min === days.max
    ? lang(locale, `${days.min} j`, `${days.min} ي`, `${days.min} d`)
    : lang(
        locale,
        `${days.min} à ${days.max} jours`,
        `من ${days.min} إلى ${days.max} أيام`,
        `${days.min}–${days.max} days`,
      );

const registerLabel = (kind: string, locale: Locale) =>
  ({
    COMMERCE: lang(locale, 'Registre du commerce', 'السجل التجاري', 'Commerce register'),
    ARTISAN: lang(locale, 'Carte d’artisan', 'بطاقة الحرفي', 'Craftsman card'),
    AUTO_ENTREPRENEUR: lang(
      locale,
      'Carte d’auto-entrepreneur',
      'بطاقة المقاول الذاتي',
      'Auto-entrepreneur card',
    ),
  })[kind] ?? kind;

/**
 * Printable summary of one seller's part of an order: seller legal identity (law 18-05) as
 * recorded when the order was placed, delivery details, lines and the amount paid on delivery.
 */
export function OrderDocument({
  sellerOrder,
  locale,
}: {
  readonly sellerOrder: SellerOrder;
  readonly locale: Locale;
}) {
  const snapshot = sellerOrder.snapshot;
  const deposit = sellerOrder.preorderImport?.depositMinor ?? 0;
  const legal = snapshot.sellerLegal ?? null;
  const contact = sellerOrder.deliveryContact ?? null;
  const destination = snapshot.deliveryRate?.destination ?? null;
  const days = snapshot.deliveryRate?.deliveryDays ?? null;
  const live = sellerOrder.paymentState === 'CASH_ON_DELIVERY';
  return (
    <article className="order-document">
      <h1>{lang(locale, 'Récapitulatif de commande', 'ملخص الطلب', 'Order summary')}</h1>
      <dl className="order-document__meta">
        <dt>{lang(locale, 'N° de commande vendeur', 'رقم طلب البائع', 'Seller order no.')}</dt>
        <dd>
          <bdi>{sellerOrder.id}</bdi>
        </dd>
        <dt>{lang(locale, 'Commande', 'الطلب', 'Order')}</dt>
        <dd>
          <bdi>{sellerOrder.orderId}</bdi>
        </dd>
        <dt>{lang(locale, 'Passée le', 'تاريخ الطلب', 'Placed on')}</dt>
        <dd>{orderDate(sellerOrder.createdAt, locale)}</dd>
      </dl>
      <div className="order-document__parties">
        <section>
          <h2>{lang(locale, 'Vendeur', 'البائع', 'Seller')}</h2>
          {legal ? (
            <dl>
              <dt>
                {lang(
                  locale,
                  'Nom ou raison sociale',
                  'الاسم أو التسمية التجارية',
                  'Name or company name',
                )}
              </dt>
              <dd>
                <bdi>{legal.legalName}</bdi>
              </dd>
              <dt>{registerLabel(legal.registerKind, locale)}</dt>
              <dd>
                <bdi>{legal.registerNumber}</bdi>
              </dd>
              <dt>{lang(locale, 'NIF', 'رقم التعريف الجبائي', 'Tax ID (NIF)')}</dt>
              <dd>
                <bdi>{legal.taxId}</bdi>
              </dd>
              <dt>{lang(locale, 'Adresse', 'العنوان', 'Address')}</dt>
              <dd>
                <bdi>{legal.address}</bdi>
              </dd>
              <dt>{lang(locale, 'Téléphone', 'الهاتف', 'Phone')}</dt>
              <dd>
                <bdi dir="ltr">{legal.phone}</bdi>
              </dd>
              <dt>{lang(locale, 'E-mail', 'البريد الإلكتروني', 'Email')}</dt>
              <dd>
                <bdi dir="ltr">{legal.email}</bdi>
              </dd>
            </dl>
          ) : (
            // No legal identity on file (the legal identity tools may be switched off).
            <p>
              <strong>
                <bdi>{snapshot.sellerName}</bdi>
              </strong>
            </p>
          )}
          <p className="order-document__shop">
            {lang(locale, 'Boutique', 'المتجر', 'Shop')} : <bdi>{snapshot.sellerName}</bdi>
          </p>
        </section>
        <section>
          <h2>{lang(locale, 'Livraison', 'التوصيل', 'Delivery')}</h2>
          {contact ? (
            <dl>
              <dt>{lang(locale, 'Destinataire', 'المستلم', 'Recipient')}</dt>
              <dd>
                <bdi>{contact.recipientName}</bdi>
              </dd>
              <dt>{lang(locale, 'Téléphone', 'الهاتف', 'Phone')}</dt>
              <dd>
                <bdi dir="ltr">{contact.phone}</bdi>
              </dd>
              <dt>{lang(locale, 'Adresse', 'العنوان', 'Address')}</dt>
              <dd>
                <bdi>{[contact.addressLine, contact.city].filter(Boolean).join(', ') || '—'}</bdi>
              </dd>
              {contact.note && (
                <>
                  <dt>{lang(locale, 'Indications', 'إرشادات', 'Notes')}</dt>
                  <dd>
                    <bdi>{contact.note}</bdi>
                  </dd>
                </>
              )}
              {destination && (
                <>
                  <dt>{lang(locale, 'Commune', 'البلدية', 'Commune')}</dt>
                  <dd>
                    {localized(destination.name, locale)}
                    {destination.wilaya
                      ? ` (${destination.wilaya.code} — ${localized(destination.wilaya.name, locale)})`
                      : ''}
                  </dd>
                </>
              )}
              {snapshot.deliveryRate?.mode === 'STOP_DESK' && (
                <>
                  <dt>{lang(locale, 'Livraison', 'التوصيل', 'Delivery')}</dt>
                  <dd>
                    {lang(
                      locale,
                      'Retrait au bureau du transporteur (stop desk)',
                      'الاستلام من مكتب شركة التوصيل (stop desk)',
                      'Pickup at the courier office (stop desk)',
                    )}
                  </dd>
                </>
              )}
              {days && (
                <>
                  <dt>{lang(locale, 'Délai annoncé', 'المدة المعلنة', 'Stated time')}</dt>
                  <dd>
                    {daysLabel(days, locale)}{' '}
                    {lang(
                      locale,
                      'après expédition (selon le vendeur)',
                      'بعد الشحن (حسب البائع)',
                      'after shipping (per the seller)',
                    )}
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <p>
              {lang(
                locale,
                'Coordonnées non disponibles.',
                'المعلومات غير متوفرة.',
                'Details not available.',
              )}
            </p>
          )}
        </section>
      </div>
      <table className="order-document__lines">
        <thead>
          <tr>
            <th scope="col">{lang(locale, 'Article', 'المنتج', 'Item')}</th>
            <th scope="col">{lang(locale, 'Qté', 'الكمية', 'Qty')}</th>
            <th scope="col">{lang(locale, 'Prix unitaire', 'سعر الوحدة', 'Unit price')}</th>
            <th scope="col">{lang(locale, 'Total', 'المجموع', 'Total')}</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.items.map((item) => (
            <tr key={item.offerId}>
              <td>
                <bdi>
                  {withPack(
                    withVariant(localized(item.title, locale), item.variantLabel),
                    item.packSize,
                    locale,
                  )}
                </bdi>
              </td>
              <td>{item.quantity}</td>
              <td>
                <bdi>{money(item.unitPriceMinor, locale)}</bdi>
              </td>
              <td>
                <bdi>{money(item.unitPriceMinor * item.quantity, locale)}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              {lang(locale, 'Articles', 'المنتجات', 'Items')}
            </th>
            <td>
              <bdi>{money(snapshot.itemsSubtotalMinor, locale)}</bdi>
            </td>
          </tr>
          {snapshot.discount && (
            <tr>
              <th scope="row" colSpan={3}>
                {lang(locale, 'Code promo', 'رمز التخفيض', 'Discount code')}{' '}
                <bdi dir="ltr">{snapshot.discount.code}</bdi>
                {snapshot.discount.percentOff !== null && ` (−${snapshot.discount.percentOff} %)`}
              </th>
              <td>
                <bdi>−{money(snapshot.discount.amountMinor, locale)}</bdi>
              </td>
            </tr>
          )}
          <tr>
            <th scope="row" colSpan={3}>
              {lang(locale, 'Livraison', 'التوصيل', 'Delivery')}
            </th>
            <td>
              <bdi>{money(snapshot.shippingFeeMinor, locale)}</bdi>
            </td>
          </tr>
          {deposit > 0 && (
            <tr>
              <th scope="row" colSpan={3}>
                {lang(
                  locale,
                  'Acompte déjà reçu',
                  'العربون المستلم مسبقًا',
                  'Deposit already received',
                )}
              </th>
              <td>
                <bdi>−{money(deposit, locale)}</bdi>
              </td>
            </tr>
          )}
          <tr className="order-document__total">
            <th scope="row" colSpan={3}>
              {live
                ? lang(
                    locale,
                    'Montant à encaisser à la livraison',
                    'المبلغ المستحق عند الاستلام',
                    'Amount to collect on delivery',
                  )
                : lang(
                    locale,
                    'Total (commande de test)',
                    'المجموع (طلب تجريبي)',
                    'Total (test order)',
                  )}
            </th>
            <td>
              <bdi>{money(remainingToCollectMinor(sellerOrder), locale)}</bdi>
            </td>
          </tr>
        </tfoot>
      </table>
      <p>
        {live
          ? lang(
              locale,
              'Paiement en espèces à la réception, au vendeur ou à son livreur.',
              'الدفع نقدًا عند الاستلام للبائع أو لمندوب التوصيل.',
              'Cash payment on receipt, to the seller or its courier.',
            )
          : lang(
              locale,
              'Commande de test : aucun paiement ni livraison.',
              'طلب تجريبي: لا دفع ولا توصيل.',
              'Test order: no payment or delivery.',
            )}
      </p>
      <p className="order-document__note">
        {lang(
          locale,
          'Récapitulatif établi par Atlas DZ à partir de la commande, à joindre au colis. Il ne remplace pas la facture que vous remettez au client. Identité du vendeur telle que déclarée au moment de la commande (loi 18-05).',
          'ملخص أعدّته Atlas DZ انطلاقًا من الطلب، يُرفق بالطرد، ولا يعوّض الفاتورة التي تسلّمها للزبون. هوية البائع كما صرّح بها وقت الطلب (القانون 18-05).',
          'Summary prepared by Atlas DZ from the order, to include in the parcel. It does not replace the invoice you give the customer. Seller identity as declared when the order was placed (law 18-05).',
        )}
      </p>
    </article>
  );
}
