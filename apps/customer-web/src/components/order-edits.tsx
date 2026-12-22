import type { SellerOrder } from '@atlas/contracts';
import { formatMoney } from '@/lib/catalog-view';
import { contentLocale, lang, withPack, withVariant, type Locale } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';

type Item = {
  readonly offerId: string;
  readonly title: { readonly fr: string; readonly ar: string; readonly en?: string | undefined };
  readonly quantity: number;
  readonly packSize?: number | undefined;
  readonly variantLabel?: string | null | undefined;
};

const REASONS = {
  CUSTOMER_REQUEST: ['à votre demande', 'بناءً على طلبك', 'at your request'],
  OUT_OF_STOCK: ['un produit est épuisé', 'نفد أحد المنتجات', 'a product is out of stock'],
  GOODWILL: ['geste commercial', 'بادرة تجارية', 'goodwill gesture'],
  CORRECTION: ['correction', 'تصحيح', 'correction'],
  OTHER: ['autre raison', 'سبب آخر', 'other reason'],
} as const;

const key = (item: Item) => `${item.offerId}:${item.packSize ?? 1}:${item.variantLabel ?? ''}`;

/** What the shop changed in its last edit (owner, 2026-12-22): lines added or removed, totals. */
export function OrderEdits({
  seller,
  locale,
}: {
  readonly seller: SellerOrder;
  readonly locale: Locale;
}) {
  const last = seller.edits?.at(-1);
  if (!last) return null;
  const before = new Map(last.previousItems.map((item) => [key(item), item]));
  const now = new Map(seller.snapshot.items.map((item) => [key(item), item]));
  const changed: { item: Item; tag: 'added' | 'removed' | 'quantity'; from?: number }[] = [];
  for (const [k, item] of now) {
    const old = before.get(k);
    if (!old) changed.push({ item, tag: 'added' });
    else if (old.quantity !== item.quantity)
      changed.push({ item, tag: 'quantity', from: old.quantity });
  }
  for (const [k, item] of before) if (!now.has(k)) changed.push({ item, tag: 'removed' });
  const [fr, ar, en] = REASONS[last.reason];
  const shop = seller.snapshot.sellerName;
  const date = orderDate(last.editedAt, locale);
  const title = (item: Item) =>
    withPack(
      withVariant(item.title[contentLocale(locale)], item.variantLabel),
      item.packSize,
      locale,
    );
  return (
    <section className="order-edits" aria-label={lang(locale, 'Modifiée', 'مُعدَّل', 'Edited')}>
      <p>
        <strong className="order-edits__badge">
          {lang(locale, 'Modifiée', 'مُعدَّل', 'Edited')}
        </strong>{' '}
        {lang(
          locale,
          `${shop} a modifié votre commande le ${date} — ${fr}.`,
          `عدّل ${shop} طلبك يوم ${date} — ${ar}.`,
          `${shop} changed your order on ${date} — ${en}.`,
        )}
      </p>
      {changed.length > 0 && (
        <ul>
          {changed.map(({ item, tag, from }) => (
            <li key={`${tag}:${key(item)}`}>
              <span className={`order-edits__tag order-edits__tag--${tag}`}>
                {tag === 'added'
                  ? lang(locale, 'ajouté', 'أُضيف', 'added')
                  : tag === 'removed'
                    ? lang(locale, 'retiré', 'أُزيل', 'removed')
                    : lang(locale, 'quantité', 'الكمية', 'quantity')}
              </span>{' '}
              {title(item)}{' '}
              {tag === 'quantity' ? (
                <bdi dir="ltr">
                  ×{from} → ×{item.quantity}
                </bdi>
              ) : (
                <bdi dir="ltr">×{item.quantity}</bdi>
              )}
            </li>
          ))}
        </ul>
      )}
      {last.previousTotalMinor !== last.totalMinor && (
        <p className="order-edits__before">
          {lang(locale, 'Avant modification', 'قبل التعديل', 'Before the change')} :{' '}
          <s>
            <bdi>{formatMoney(last.previousTotalMinor, locale)}</bdi>
          </s>{' '}
          → <bdi>{formatMoney(last.totalMinor, locale)}</bdi>
        </p>
      )}
      <p className="order-edits__hint">
        {lang(
          locale,
          'Pas d’accord ? Écrivez à la boutique ou annulez tant que le colis n’est pas expédié.',
          'غير موافق؟ راسل المتجر أو ألغِ الطلب ما دام الطرد لم يُشحن.',
          'Not OK with it? Write to the shop or cancel while the parcel has not shipped.',
        )}
      </p>
    </section>
  );
}
