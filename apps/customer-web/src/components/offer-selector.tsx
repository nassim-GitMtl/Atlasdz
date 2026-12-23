'use client';

import { PromoPanel } from './promo-panel';
import { CheckCircle, Clock, Storefront, Truck } from '@phosphor-icons/react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useHidden } from './hidden-context';
import { PromoPrice } from './promo-price';
import { AutoDiscountNote, FreeShippingNote } from './auto-discount';
import { VerifiedBadge } from './verified-badge';
import { ShopWhatsapp } from './shop-whatsapp';

import { VARIANT_KIND_LABELS, type CatalogProduct } from '@atlas/contracts';

import { compareOffers, formatMoney } from '@/lib/catalog-view';
import { copy, lang, localizedHref, type Locale } from '@/lib/i18n';
import { AddCartForm } from './cart-forms';
import { preorderCopy, preorderText } from '@/lib/preorder';
import { stockLabel } from '@/lib/stock';
import { pickVariant, splitVariants, swatchColor, valueState } from '@/lib/variant-axes';
import {
  offerAvailable,
  packChoices,
  packLabel,
  perPieceMinor,
  perPieceSuffix,
  pieceLabel,
  startingChoice,
} from '@/lib/packs';

type Offer = CatalogProduct['offers'][number];

export function OfferSelector({
  offers,
  productSlug,
  productName,
  imageUrl = null,
  locale,
  variants = [],
  variantKind = null,
  initialVariantId = null,
}: {
  readonly offers: readonly Offer[];
  readonly productSlug: string;
  /** For the panel that opens once the item is in the cart. */
  readonly productName: string;
  readonly imageUrl?: string | null;
  readonly locale: Locale;
  /** Options buyers choose first (sizes, colours, styles); empty for a plain product. */
  readonly variants?: CatalogProduct['variants'];
  readonly variantKind?: CatalogProduct['variantKind'];
  readonly initialVariantId?: string | null;
}) {
  const hidden = useHidden();
  // Offers from shops this customer blocked are left out.
  const all = useMemo(
    () => offers.filter((offer) => !hidden.sellerBlocked(offer.seller.id)).sort(compareOffers),
    [offers, hidden],
  );
  const hasOptions = variants.length > 0 && variantKind;
  // Start on the asked option, else the first one some seller has in stock.
  const firstVariant =
    variants.find((variant) => variant.id === initialVariantId) ??
    variants.find((variant) =>
      all.some((offer) => offer.variantId === variant.id && offerAvailable(offer)),
    ) ??
    variants[0];
  const [variantId, setVariantId] = useState(firstVariant?.id ?? '');
  const ordered = hasOptions ? all.filter((offer) => offer.variantId === variantId) : all;
  const initial = ordered.find(offerAvailable) ?? ordered[0];
  const [selectedId, setSelectedId] = useState(initial?.id ?? '');
  const selected = ordered.find((offer) => offer.id === selectedId) ?? initial;
  // Single piece or a pack (owner, 2026-12-21): kept per offer, single pieces first.
  const [packs, setPacks] = useState<Record<string, number>>({});
  const choices = selected ? packChoices(selected) : [];
  const choice =
    choices.find((option) => option.size === (selected && packs[selected.id])) ?? choices[0];
  const packSize = choice?.size ?? 1;
  const itemPrice = choice?.priceMinor ?? selected?.priceMinor ?? 0;
  const t = copy[locale];
  const inStock = (id: string) =>
    all.some((offer) => offer.variantId === id && offerAvailable(offer));

  const chooseVariant = (id: string) => {
    setVariantId(id);
    const best = all.find((offer) => offer.variantId === id && offerAvailable(offer));
    setSelectedId(best?.id ?? '');
  };
  // Colour and size rows (owner, 2026-12-23); odd labels keep the plain list.
  const split = hasOptions ? splitVariants(variantKind, variants) : null;
  const chosen = split ? split.valuesOf(variantId) : [];
  const soldOut = lang(locale, ' (épuisé)', ' (نفد)', ' (sold out)');

  const picker = split ? (
    <div className="variant-axes">
      {split.axes.map((axis, index) => (
        <fieldset key={axis.kind} className={`variant-picker variant-picker--${axis.kind}`}>
          <legend>
            {VARIANT_KIND_LABELS[axis.kind][locale]}
            {chosen[index] ? (
              <strong>
                {lang(locale, ' : ', ': ', ': ')}
                {chosen[index]}
              </strong>
            ) : null}
          </legend>
          <div className={axis.kind === 'color' ? 'variant-swatches' : 'variant-options'}>
            {axis.values.map((value) => {
              const state = valueState(split, variantId, index, value, inStock);
              const target = pickVariant(split, variantId, index, value, inStock);
              const selected = chosen[index] === value;
              const swatch = axis.kind === 'color' ? swatchColor(value) : null;
              return (
                <label
                  key={value}
                  className={`${axis.kind === 'color' ? 'variant-swatch' : 'variant-option'}${
                    selected ? ' is-selected' : ''
                  }${state === 'ok' ? '' : ' is-out'}${state === 'missing' ? ' is-missing' : ''}`}
                >
                  <input
                    type="radio"
                    name={`variant-${axis.kind}`}
                    value={value}
                    checked={selected}
                    disabled={target === undefined}
                    onChange={() => target && chooseVariant(target)}
                  />
                  {axis.kind === 'color' ? (
                    <span
                      className={`variant-swatch__dot${swatch ? '' : ' variant-swatch__dot--none'}`}
                      style={swatch ? { background: swatch } : undefined}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className="variant-value">{value}</span>
                  {state === 'ok' ? null : <span className="sr-only">{soldOut}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  ) : hasOptions ? (
    <fieldset className="variant-picker">
      <legend>
        {VARIANT_KIND_LABELS[variantKind][locale]}
        {variants.find((variant) => variant.id === variantId) ? (
          <strong>
            {lang(locale, ' : ', ': ', ': ')}
            {variants.find((variant) => variant.id === variantId)?.label}
          </strong>
        ) : null}
      </legend>
      <div className="variant-options">
        {variants.map((variant) => (
          <label
            key={variant.id}
            className={`variant-option ${variant.id === variantId ? 'is-selected' : ''} ${
              inStock(variant.id) ? '' : 'is-out'
            }`}
          >
            <input
              type="radio"
              name="variant"
              value={variant.id}
              checked={variant.id === variantId}
              onChange={() => chooseVariant(variant.id)}
            />
            <span>{variant.label}</span>
            {inStock(variant.id) ? null : <span className="sr-only">{soldOut}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  ) : null;

  if (!selected)
    return picker ? (
      <section className="offer-section" aria-labelledby="offers-title">
        <h2 id="offers-title" className="sr-only">
          {t.compareOffers}
        </h2>
        {picker}
        <p className="notice">
          {lang(
            locale,
            'Aucun vendeur ne propose encore cette option. Choisissez-en une autre.',
            'لا يعرض أي بائع هذا الخيار بعد. اختر خيارًا آخر.',
            'No seller offers this option yet. Choose another one.',
          )}
        </p>
      </section>
    ) : null;

  return (
    <section className="offer-section" aria-labelledby="offers-title">
      {selected && packSize === 1 && (
        <PromoPanel
          priceMinor={selected.priceMinor}
          regularPriceMinor={selected.regularPriceMinor}
          afterMinor={selected.priceAfterPromotionMinor}
          endsAt={selected.promotionEndsAt}
          locale={locale}
        />
      )}
      {picker}
      <div className="section-heading section-heading--compact">
        <div>
          <p className="eyebrow">{t.compareTitle}</p>
          <h2 id="offers-title">{t.compareOffers}</h2>
        </div>
        <span className="count-pill">
          {ordered.length} {ordered.length === 1 ? t.offer : t.offers}
        </span>
      </div>
      <div className="offer-list">
        {ordered.map((offer) => {
          const active = offer.id === selected.id;
          const available = offerAvailable(offer);
          const starting = active && choice ? choice : startingChoice(offer);
          return (
            <label
              className={`offer-row ${active ? 'is-selected' : ''} ${available ? '' : 'is-disabled'}`}
              key={offer.id}
            >
              <input
                type="radio"
                name="selected-offer"
                value={offer.id}
                checked={active}
                disabled={!available}
                onChange={() => setSelectedId(offer.id)}
              />
              <span className="offer-check" aria-hidden="true">
                {active ? <CheckCircle size={24} weight="fill" /> : null}
              </span>
              <span className="offer-seller">
                <strong>
                  {offer.seller.name}
                  <VerifiedBadge locale={locale} verifiedAt={offer.seller.verifiedAt} />
                </strong>
                <span>
                  <Storefront aria-hidden="true" size={15} />
                  {available ? (
                    <StockText quantity={offer.availableQuantity} locale={locale} />
                  ) : (
                    t.unavailable
                  )}
                </span>
              </span>
              <span className="offer-meta">
                {offer.preorder ? (
                  <span className="preorder-note">
                    <strong className="preorder-badge">{preorderCopy[locale].badge}</strong>
                    {preorderText(offer.preorder, locale)}
                  </span>
                ) : (
                  <span>
                    <Clock aria-hidden="true" size={16} />
                    {t.preparation} {offer.handlingDays} {offer.handlingDays === 1 ? t.day : t.days}
                  </span>
                )}
                <span>
                  <Truck aria-hidden="true" size={16} />
                  {t.shippingAtCheckout}
                </span>
              </span>
              <span className="offer-price-block">
                <strong className="offer-price" dir="ltr">
                  {formatMoney(starting.priceMinor, locale)}
                </strong>
                {starting.size > 1 && <small>{packLabel(starting.size, locale)}</small>}
                {starting.size === 1 && (
                  <PromoPrice
                    priceMinor={offer.priceMinor}
                    regularPriceMinor={offer.regularPriceMinor}
                    endsAt={offer.promotionEndsAt}
                    locale={locale}
                  />
                )}
              </span>
              <span className="sr-only">{active ? t.selectedOffer : t.chooseOffer}</span>
            </label>
          );
        })}
      </div>
      {choices.length > 1 || packSize > 1 ? (
        <fieldset className="pack-picker">
          <legend>
            {lang(locale, 'À l’unité ou en pack', 'بالقطعة أو بالحزمة', 'Single or pack')}
          </legend>
          {choices.map((option) => (
            <label
              key={option.size}
              className={`pack-option ${option.size === packSize ? 'is-selected' : ''}`}
            >
              <input
                type="radio"
                name="pack"
                value={option.size}
                checked={option.size === packSize}
                disabled={option.size > selected.availableQuantity}
                onChange={() => setPacks((all) => ({ ...all, [selected.id]: option.size }))}
              />
              <span>
                <strong>
                  {option.size === 1 ? pieceLabel(locale) : packLabel(option.size, locale)}
                </strong>
                {option.size > 1 ? (
                  <small dir="ltr">
                    {option.priceMinor % option.size !== 0 ? '≈ ' : ''}
                    {formatMoney(perPieceMinor(option.priceMinor, option.size), locale)}{' '}
                    {perPieceSuffix(locale)}
                  </small>
                ) : null}
              </span>
              <b dir="ltr">{formatMoney(option.priceMinor, locale)}</b>
            </label>
          ))}
        </fieldset>
      ) : null}
      <aside className="selected-offer" aria-live="polite">
        <div>
          <span>{t.selectedOffer}</span>
          <strong>{selected.seller.name}</strong>
        </div>
        <div>
          <span>{t.offerTotal}</span>
          <strong dir="ltr">{formatMoney(itemPrice, locale)}</strong>
        </div>
        {selected.autoDiscount && (
          <AutoDiscountNote
            discount={selected.autoDiscount}
            priceMinor={itemPrice}
            sellerName={selected.seller.name}
            locale={locale}
          />
        )}
        {selected.freeShipping && (
          <FreeShippingNote
            free={selected.freeShipping}
            sellerName={selected.seller.name}
            locale={locale}
          />
        )}
        {/* The main action sits with the price; the shop is a secondary link. */}
        <AddCartForm
          key={`${selected.id}:${packSize}`}
          offerId={selected.id}
          productSlug={productSlug}
          preorder={Boolean(selected.preorder)}
          locale={locale}
          disabled={selected.availableQuantity < packSize}
          maxQuantity={
            selected.preorder ? 99 : Math.min(99, Math.floor(selected.availableQuantity / packSize))
          }
          packSize={packSize}
          phoneBar
          item={{
            name: packSize > 1 ? `${productName} — ${packLabel(packSize, locale)}` : productName,
            imageUrl,
            priceMinor: itemPrice,
            sellerName: selected.seller.name,
            regularPriceMinor: packSize === 1 ? (selected.regularPriceMinor ?? null) : null,
          }}
        />
        <Link
          className="selected-offer__store"
          href={localizedHref(`/store/${selected.seller.slug}`, locale)}
        >
          {t.viewStore}
        </Link>
        <ShopWhatsapp
          number={selected.seller.whatsapp}
          locale={locale}
          className="selected-offer__store"
          message={lang(
            locale,
            `Bonjour, je vous écris d’Atlas DZ à propos de « ${productName} ».`,
            `السلام عليكم، أكتب لكم من أطلس دي زد بخصوص «${productName}».`,
            `Hello, I’m writing from Atlas DZ about “${productName}”.`,
          )}
        />
      </aside>
    </section>
  );
}

/** « En stock », or « Stock faible » when 5 or fewer are left, never a number (owner, 2026-12-20). */
function StockText({ quantity, locale }: { readonly quantity: number; readonly locale: Locale }) {
  const { text, low } = stockLabel(quantity, locale);
  return <span className={low ? 'stock-low' : undefined}>{text}</span>;
}
