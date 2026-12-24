import { say } from '@/lib/notification-copy';
import { isLowStock, stockWords } from '@/lib/stock';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ShopWhatsapp } from '@/components/shop-whatsapp';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { promoPercent } from '@/lib/promo-list';
import { Fennou } from '@/components/fennou';
import { firstAddCheer } from '@/lib/fennou-config';

import { FavoriteButton } from '@/components/favorite-button';
import { PhotoGallery } from '@/components/photo-gallery';
import { StockAlertCard } from '@/components/stock-alert';
import { ProductQuestions } from '@/components/product-questions';
import { ReportProduct } from '@/components/report-product';
import { RatingLine, RatingSummary, PublicReviewItem } from '@/components/reviews';
import { ProductCard } from '@/components/product-card';
import { Stepper } from '@/components/stepper';
import { Button, Card, LoadState, Notice, Screen, text } from '@/components/ui';
import { api, errorCode } from '@/lib/api';
import { ShopPanel } from '@/components/shop-mark';
import { announceAdded } from '@/lib/added-to-cart';
import { useCart } from '@/lib/cart';
import { OptionChips } from '@/components/option-chips';
import { VariantAxes } from '@/components/variant-axes';
import { splitVariants } from '@/lib/variant-axes';
import { defaultVariant, offersFor, summarize } from '@/lib/collections';
import { shareLink } from '@/lib/config';
import { fill, formatDate, formatDeliveryDays, formatMoney, localized } from '@/lib/format';
import { CommuneSheet, useHomeCommune } from '@/components/commune-sheet';
import { SponsoredRow } from '@/components/sponsored-row';
import { useDeliveryFees } from '@/lib/use-delivery-fees';
import { useSponsored } from '@/lib/sponsored';
import { useHidden } from '@/lib/hidden';
import { useI18n } from '@/lib/i18n';
import { PromoPanel } from '@/components/promo-panel';
import { useLibrary } from '@/lib/library';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { CatalogProduct, CatalogProductList, ReviewPage } from '@/lib/types';
import { useRequest } from '@/lib/use-request';
import { PreorderNote } from '@/components/preorder-note';
import { packChoices, packLabel, perPieceMinor, perPieceSuffix, startingChoice } from '@/lib/packs';

export default function ProductScreen() {
  const { slug, option } = useLocalSearchParams<{ slug: string; option?: string }>();
  const { t, locale } = useI18n();
  const session = useSession();
  const cart = useCart();
  const { viewed } = useLibrary();
  const product = useRequest(`product:${slug}`, () =>
    api<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`),
  );
  const reviews = useRequest(`reviews:product:${slug}`, () =>
    api<ReviewPage>(`/api/v1/catalog/products/${encodeURIComponent(slug)}/reviews`),
  );
  const category = product.data?.category.slug;
  const similar = useRequest(category ? `similar:${category}` : null, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?category=${encodeURIComponent(category ?? '')}&limit=12`,
    ),
  );
  const others = (similar.data?.items ?? []).filter((other) => other.slug !== slug).slice(0, 10);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [cheer, setCheer] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Single piece or a pack, per offer (owner, 2026-12-21).
  const [packs, setPacks] = useState<Record<string, number>>({});

  const item = product.data;
  // Options (sizes, colours, styles): chosen first, then the sellers of that option.
  const [picked, setPicked] = useState<string | null>(null);
  const variantId = item ? (picked ?? defaultVariant(item, option)) : null;
  const hidden = useHidden();
  // Offers from shops this customer blocked are left out.
  const shown = item
    ? offersFor(item, variantId).filter((offer) => !hidden.sellerBlocked(offer.seller.id))
    : [];
  const chosenVariant = item?.variants?.find((variant) => variant.id === variantId);
  // Colour and size rows (owner, 2026-12-23); odd labels keep the plain chips.
  const split = item ? splitVariants(item.variantKind, item.variants ?? []) : null;
  const optionInStock = (id: string) =>
    item?.offers.some((offer) => offer.variantId === id && offer.availableQuantity > 0) ?? false;
  const pickOption = (id: string) => {
    setPicked(id);
    setAdded(null);
  };
  // Recently viewed: once per loaded product.
  useEffect(() => {
    if (item) viewed(summarize(item));
  }, [item, viewed]);

  // No account needed to shop: signed out, the cart is kept on the phone until checkout.
  async function addToCart(offerId: string) {
    setAdding(offerId);
    setFailure(null);
    try {
      await cart.add(offerId, quantity, slug, false, packOf(offerId));
      setAdded(offerId);
      // The cart opens in a popup: order now or keep shopping (owner, 2026-12-23).
      announceAdded(offerId);
      // Fennou cheers the first add of the app session only, after the cart confirmed it.
      if (firstAddCheer()) setCheer(true);
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setAdding(null);
    }
  }

  // « Acheter » (canvas 2b, owner 2026-12-17): exactly this quantity, then checkout of this item
  // alone; the rest of the cart stays for later.
  async function buyNow(offerId: string) {
    setAdding(offerId);
    setFailure(null);
    try {
      await cart.add(offerId, quantity, slug, true, packOf(offerId));
      router.push({ pathname: '/checkout', params: { only: offerId } });
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setAdding(null);
    }
  }

  const title = item ? localized(item.title, locale) : '';
  const share = () =>
    void Share.share({
      message: fill(t.product.shareText, { title, url: shareLink(`/product/${slug}`, locale) }),
    });
  // Sellers browse the shop but buy with a customer account.
  const buying = session.actor !== 'seller';
  const maxQuantity = Math.max(
    1,
    Math.min(99, Math.max(...(shown.map((offer) => offer.availableQuantity) ?? [1]), 1)),
  );

  // The cheapest offer that can be bought now, for the bar at the bottom (canvas 2b).
  const barOffer = [...shown]
    .filter((offer) => offer.availableQuantity >= quantity || offer.preorder)
    .sort((a, b) => startingChoice(a).priceMinor - startingChoice(b).priceMinor)[0];
  // The shop shown on the page and in the bar: the one picked in « Autres vendeurs », else the
  // cheapest that can be bought now.
  const [chosen, setChosen] = useState<string | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);
  const [fullText, setFullText] = useState(false);
  const offer = shown.find((o) => o.id === chosen) ?? barOffer ?? shown[0];
  const shopSlug = offer?.seller.slug ?? null;
  // « Autres promos de cette boutique » (canvas AUSBq5b2AN5nG175oMzi8v), as on the website.
  const shopDeals = useRequest(shopSlug ? `shop-deals:${shopSlug}` : null, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?seller=${encodeURIComponent(shopSlug ?? '')}&promo=true&limit=6`,
    ),
  );
  const deals = (shopDeals.data?.items ?? []).filter((other) => other.slug !== slug).slice(0, 5);
  // « Du même vendeur, dans le même colis » (owner, 2026-12-23, canvas 69273oBfTGCMtyCpHvBjFY):
  // each shop sends its order as one parcel.
  const shopMore = useRequest(shopSlug ? `shop-more:${shopSlug}` : null, () =>
    api<CatalogProductList>(
      `/api/v1/catalog/products?seller=${encodeURIComponent(shopSlug ?? '')}&limit=10`,
    ),
  );
  const sameShop = (shopMore.data?.items ?? [])
    .filter((other) => other.slug !== slug && !deals.some((deal) => deal.slug === other.slug))
    .slice(0, 8);
  const sponsored = useSponsored('PRODUCT', slug);
  // The real delivery fee to the customer's commune, near the top (owner, 2026-12-23).
  const commune = useHomeCommune();
  const [picking, setPicking] = useState(false);
  const fees = useDeliveryFees(commune.id, offer ? [offer.seller.id] : [], 'product', 0);
  const fee = fees.items?.find((item) => item.sellerId === offer?.seller.id);
  const shopRating = useRequest(shopSlug ? `shop-rating:${shopSlug}` : null, () =>
    api<{ average: number | null; count: number }>(
      `/api/v1/catalog/sellers/${encodeURIComponent(shopSlug ?? '')}/rating`,
    ),
  );
  const choices = offer ? packChoices(offer) : [];
  const choice = choices.find((c) => c.size === (offer && packs[offer.id])) ?? choices[0];
  const packSize = choice?.size ?? 1;
  const itemPrice = choice?.priceMinor ?? offer?.priceMinor ?? 0;
  const barRegular = offer && packSize === 1 ? offer.regularPriceMinor : null;
  const barSaving =
    barRegular && barRegular > itemPrice
      ? {
          percent: promoPercent({ priceMinor: itemPrice, regularPriceMinor: barRegular }) ?? 0,
          amount: barRegular - itemPrice,
        }
      : null;
  function packOf(offerId: string): number {
    const target = shown.find((o) => o.id === offerId);
    const options = target ? packChoices(target) : [];
    return (options.find((c) => c.size === packs[offerId]) ?? options[0])?.size ?? 1;
  }
  const sellable = !!offer && (offer.availableQuantity >= quantity * packSize || !!offer.preorder);
  const buyLabel = locale === 'ar' ? 'اشترِ الآن' : locale === 'en' ? 'Buy now' : 'Acheter';

  return (
    <View style={styles.page}>
      <Screen
        refreshing={product.loading && !!item}
        onRefresh={() => {
          void product.reload();
          void reviews.reload();
        }}
      >
        <Stack.Screen
          options={{
            title,
            headerRight: item
              ? () => (
                  <View style={styles.headerActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t.common.share}
                      onPress={share}
                      hitSlop={10}
                      style={styles.headerButton}
                    >
                      <Ionicons name="share-outline" size={23} color="#fff" />
                    </Pressable>
                    <FavoriteButton item={summarize(item)} />
                  </View>
                )
              : undefined,
          }}
        />
        <LoadState
          loading={product.loading && !item}
          error={item ? undefined : product.error}
          onRetry={() => void product.reload()}
        />
        {item ? (
          <>
            {/* Simplified page (owner, 2026-12-20): title, photos, description, then one card
                for the chosen shop; the price sits in the fixed bar with the two buttons. */}
            <View style={styles.gap}>
              {/* Shop on the left, stars on the right (owner, 2026-12-20, as on Amazon). */}
              <View style={styles.headRow}>
                {offer ? (
                  <Pressable
                    accessibilityRole="link"
                    style={styles.headShop}
                    onPress={() => router.push(`/store/${offer.seller.slug}`)}
                  >
                    <Text style={styles.shopLine} numberOfLines={1}>
                      {offer.seller.name}
                    </Text>
                  </Pressable>
                ) : null}
                {reviews.data && reviews.data.summary.count > 0 ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityHint={t.reviews.title}
                    style={styles.headStars}
                    onPress={() => router.push(`/reviews/${slug}`)}
                  >
                    <RatingLine summary={reviews.data.summary} />
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.headTitle}>{title}</Text>
              {offer ? (
                // The price under the title (owner, 2026-12-23), as well as in the bar.
                <View style={styles.bigPriceRow}>
                  <Text style={[styles.bigPrice, barSaving !== null && styles.barPromo]}>
                    {formatMoney(itemPrice, locale)}
                  </Text>
                  {barSaving !== null && barRegular ? (
                    <>
                      <Text style={styles.bigRegular}>{formatMoney(barRegular, locale)}</Text>
                      <Text style={styles.bigCut}>−{barSaving.percent} %</Text>
                    </>
                  ) : null}
                </View>
              ) : null}
            </View>
            <PhotoGallery
              urls={[item.imageUrl, ...(item.gallery ?? [])]}
              label={title}
              thumbLabel={t.product.photos}
            />
            {offer ? (
              <Card>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPicking(true)}
                  style={styles.infoRow}
                >
                  <View style={[styles.infoIcon, { backgroundColor: colors.soft }]}>
                    <Ionicons name="car-outline" size={21} color={colors.primary} />
                  </View>
                  <View style={styles.grow}>
                    <Text style={styles.infoTitle}>
                      {!commune.id
                        ? say(locale, [
                            'Choisir ma commune pour voir la livraison',
                            'اختر بلديتك لمعرفة التوصيل',
                            'Choose your commune to see delivery',
                          ])
                        : fee?.available === false
                          ? `${say(locale, ['Pas de livraison à', 'لا توصيل إلى', 'No delivery to'])} ${commune.short ?? ''}`
                          : fee?.available && fee.shippingFeeMinor !== null
                            ? `${say(locale, ['Livraison à', 'التوصيل إلى', 'Delivery to'])} ${commune.short ?? ''} : ${
                                fee.shippingFeeMinor === 0
                                  ? say(locale, ['gratuite', 'مجاني', 'free'])
                                  : formatMoney(fee.shippingFeeMinor, locale)
                              }`
                            : `${say(locale, ['Livraison à', 'التوصيل إلى', 'Delivery to'])} ${commune.short ?? ''}`}
                    </Text>
                    {offer.preorder ? null : (
                      <Text style={text.muted}>
                        {fill(t.product.handling, { n: offer.handlingDays })}
                        {fee?.available && fee.deliveryDays
                          ? ` · ${say(locale, ['livré en', 'يصل خلال', 'arrives in'])} ${formatDeliveryDays(fee.deliveryDays, locale)}`
                          : ''}
                      </Text>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
                {offer.preorder ? null : (
                  <View style={styles.infoRow}>
                    <View style={[styles.infoIcon, { backgroundColor: colors.successSoft }]}>
                      <Ionicons name="cash-outline" size={21} color={colors.success} />
                    </View>
                    <View style={styles.grow}>
                      <Text style={styles.infoTitle}>
                        {say(locale, [
                          'Paiement à la livraison',
                          'الدفع عند الاستلام',
                          'Cash on delivery',
                        ])}
                      </Text>
                      <Text style={text.muted}>
                        {say(locale, [
                          'Vous payez le vendeur en recevant le colis',
                          'تدفع للبائع عند استلام الطرد',
                          'You pay the seller when the parcel arrives',
                        ])}
                      </Text>
                    </View>
                  </View>
                )}
              </Card>
            ) : null}
            <CommuneSheet forced={picking} onClose={() => setPicking(false)} />
            <Card>
              <Text style={text.heading}>{t.product.description}</Text>
              <Text style={text.body} numberOfLines={fullText ? undefined : 6}>
                {localized(item.description, locale)}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setFullText((open) => !open)}
                style={styles.sellerLink}
              >
                <Text style={text.link}>
                  {fullText
                    ? say(locale, ['Voir moins', 'عرض أقل', 'Show less'])
                    : say(locale, ['Voir plus', 'عرض المزيد', 'Show more'])}
                </Text>
              </Pressable>
            </Card>
            {split && variantId ? (
              <VariantAxes
                split={split}
                selected={variantId}
                onSelect={pickOption}
                available={optionInStock}
              />
            ) : item.variants?.length && item.variantKind ? (
              <View style={styles.gap}>
                <Text style={text.heading}>
                  {chosenVariant
                    ? fill(t.variants.chosen, {
                        kind: t.variants[item.variantKind],
                        label: chosenVariant.label,
                      })
                    : t.variants[item.variantKind]}
                </Text>
                <OptionChips
                  variants={item.variants}
                  selected={variantId}
                  onSelect={pickOption}
                  available={optionInStock}
                />
              </View>
            ) : null}
            {shown.length === 0 ? <Notice tone="info">{t.variants.noOffer}</Notice> : null}
            {offer ? (
              <Card>
                <Text
                  style={
                    offer.availableQuantity <= 0
                      ? text.muted
                      : isLowStock(offer.availableQuantity)
                        ? styles.lowStock
                        : styles.inStock
                  }
                >
                  {offer.availableQuantity > 0
                    ? say(locale, stockWords(offer.availableQuantity))
                    : t.product.outOfStock}
                  {offer.preorder ? null : (
                    <Text style={text.muted}>
                      {` · ${fill(t.product.handling, { n: offer.handlingDays })}`}
                    </Text>
                  )}
                </Text>
                {offer.preorder ? <PreorderNote preorder={offer.preorder} /> : null}
                {packSize === 1 &&
                offer.regularPriceMinor &&
                offer.regularPriceMinor > offer.priceMinor ? (
                  // The promotion block, as on the website (owner, 2026-12-23).
                  <PromoPanel
                    priceMinor={offer.priceMinor}
                    regularPriceMinor={offer.regularPriceMinor}
                    afterMinor={offer.priceAfterPromotionMinor}
                    endsAt={offer.promotionEndsAt}
                    locale={locale}
                  />
                ) : null}
                {offer.autoDiscount ? (
                  // The shop's automatic discount (owner, 2026-12-11), applied in the cart.
                  <Notice tone="info">
                    {(() => {
                      const d = offer.autoDiscount;
                      const after = itemPrice - Math.floor((itemPrice * d.percentOff) / 100);
                      const reached = d.minSubtotalMinor <= itemPrice;
                      const until = d.endsAt
                        ? ` · ${fill(t.promo.until, { date: formatDate(d.endsAt, locale) })}`
                        : '';
                      return locale === 'ar'
                        ? `−${d.percentOff} ٪ لدى ${offer.seller.name}: ${reached ? `${formatMoney(after, locale)} بعد التخفيض، تلقائيًا في السلة` : `تلقائيًا ابتداءً من ${formatMoney(d.minSubtotalMinor, locale)}`}${until}`
                        : locale === 'en'
                          ? `−${d.percentOff}% at ${offer.seller.name}: ${reached ? `${formatMoney(after, locale)} after discount, applied in the cart` : `applied from ${formatMoney(d.minSubtotalMinor, locale)}`}${until}`
                          : `−${d.percentOff} % chez ${offer.seller.name} : ${reached ? `${formatMoney(after, locale)} après remise, appliquée au panier` : `appliquée dès ${formatMoney(d.minSubtotalMinor, locale)}`}${until}`;
                    })()}
                  </Notice>
                ) : null}
                {offer.freeShipping ? (
                  // « Livraison gratuite dès X DA » (owner, 2026-12-12), applied at checkout.
                  <Notice tone="success">
                    {(() => {
                      const f = offer.freeShipping;
                      const amount = formatMoney(f.minSubtotalMinor, locale);
                      const where =
                        f.modes === 'HOME'
                          ? locale === 'ar'
                            ? ' (إلى المنزل)'
                            : locale === 'en'
                              ? ' (home)'
                              : ' (à domicile)'
                          : f.modes === 'DESK'
                            ? locale === 'ar'
                              ? ' في المكتب؛ وإلى المنزل ادفع الفرق،'
                              : locale === 'en'
                                ? ' at the office (at home, pay the difference)'
                                : ' au bureau (à domicile, payez la différence)'
                            : '';
                      const some = f.someWilayas
                        ? locale === 'ar'
                          ? ' · في بعض الولايات'
                          : locale === 'en'
                            ? ' · in some wilayas'
                            : ' · dans certaines wilayas'
                        : '';
                      return locale === 'ar'
                        ? `توصيل مجاني ابتداءً من ${amount}${where} لدى ${offer.seller.name}${some}`
                        : locale === 'en'
                          ? `Free shipping from ${amount}${where} at ${offer.seller.name}${some}`
                          : `Livraison gratuite dès ${amount}${where} chez ${offer.seller.name}${some}`;
                    })()}
                  </Notice>
                ) : null}
                {buying && (choices.length > 1 || packSize > 1) ? (
                  <View style={styles.packs} accessibilityRole="radiogroup">
                    {choices.map((c) => {
                      const on = c.size === packSize;
                      return (
                        <Pressable
                          key={c.size}
                          accessibilityRole="radio"
                          accessibilityLabel={`${packLabel(c.size, locale)} · ${formatMoney(c.priceMinor, locale)}`}
                          accessibilityState={{ checked: on }}
                          onPress={() => {
                            setPacks((all) => ({ ...all, [offer.id]: c.size }));
                            setQuantity(1);
                          }}
                          style={[styles.pack, on && styles.packOn]}
                        >
                          <View style={styles.grow}>
                            <Text style={text.body}>{packLabel(c.size, locale)}</Text>
                            {c.size > 1 ? (
                              <Text style={text.muted}>
                                {`${c.priceMinor % c.size !== 0 ? '≈ ' : ''}${formatMoney(perPieceMinor(c.priceMinor, c.size), locale)} ${perPieceSuffix(locale)}`}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={styles.packPrice}>{formatMoney(c.priceMinor, locale)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                {buying ? (
                  <View style={styles.quantity}>
                    <Text style={[text.body, styles.grow]}>{t.product.quantity}</Text>
                    <Stepper
                      value={quantity}
                      min={1}
                      max={
                        packSize > 1 && !offer.preorder
                          ? Math.max(
                              1,
                              Math.min(99, Math.floor(offer.availableQuantity / packSize)),
                            )
                          : maxQuantity
                      }
                      decreaseLabel={t.cart.decrease}
                      increaseLabel={t.cart.increase}
                      onChange={setQuantity}
                    />
                  </View>
                ) : null}
                {added === offer.id ? (
                  <View style={styles.addedRow}>
                    {cheer ? <Fennou variant="added-to-cart" size={64} /> : null}
                    <View style={styles.addedButton}>
                      <Button
                        label={t.product.viewCart}
                        variant="secondary"
                        onPress={() => router.navigate('/cart')}
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            ) : null}
            {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
            {offer && sameShop.length > 0 ? (
              <>
                <Text style={text.heading}>
                  {say(locale, [
                    'Du même vendeur, dans le même colis',
                    'من نفس البائع، في نفس الطرد',
                    'Same shop, same parcel',
                  ])}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.similar}
                >
                  {sameShop.map((other) => (
                    <ProductCard key={other.id} product={other} compact quick />
                  ))}
                </ScrollView>
              </>
            ) : null}
            {offer ? <ShopPanel shop={offer.seller} rating={shopRating.data} /> : null}
            {offer ? (
              <View style={styles.chips}>
                {buying ? (
                  // Ask the shop before ordering (owner, 2026-12-18).
                  <Pressable
                    accessibilityRole="link"
                    onPress={() =>
                      session.status === 'signedIn'
                        ? router.push({
                            pathname: '/messages/chat',
                            params: { shop: offer.seller.slug, product: slug },
                          })
                        : router.push('/login')
                    }
                    style={styles.chip}
                  >
                    <Ionicons name="chatbubble-outline" size={16} color={colors.ink} />
                    <Text style={styles.chipText}>
                      {say(locale, ['Poser une question', 'اطرح سؤالًا', 'Ask a question'])}
                    </Text>
                  </Pressable>
                ) : null}
                {buying ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push({ pathname: '/lists', params: { add: slug } })}
                    style={styles.chip}
                  >
                    <Ionicons name="add" size={16} color={colors.ink} />
                    <Text style={styles.chipText}>
                      {say(locale, ['Ajouter à une liste', 'أضف إلى قائمة', 'Add to a list'])}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {offer ? (
              <ShopWhatsapp
                number={offer.seller.whatsapp}
                message={
                  locale === 'ar'
                    ? `السلام عليكم، أكتب لكم من أطلس دي زد بخصوص «${title}».`
                    : locale === 'en'
                      ? `Hello, I’m writing from Atlas DZ about “${title}”.`
                      : `Bonjour, je vous écris d’Atlas DZ à propos de « ${title} ».`
                }
              />
            ) : null}
            {/* Other shops selling it (owner, 2026-12-20): a small line that opens their prices. */}
            {offer && shown.length > 1 ? (
              <Card>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setOthersOpen((open) => !open)}
                  style={[styles.sellerLink, styles.othersHead]}
                >
                  <Text style={[text.body, styles.grow]}>
                    {say(locale, ['Autres vendeurs', 'بائعون آخرون', 'Other sellers'])} (
                    {shown.length - 1})
                  </Text>
                  <Ionicons
                    name={othersOpen ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.muted}
                  />
                </Pressable>
                {othersOpen
                  ? shown
                      .filter((other) => other.id !== offer.id)
                      .map((other) => (
                        <Pressable
                          key={other.id}
                          accessibilityRole="button"
                          onPress={() => {
                            setChosen(other.id);
                            setOthersOpen(false);
                            setAdded(null);
                          }}
                          style={[styles.sellerLink, styles.othersHead]}
                        >
                          <Text style={[text.body, styles.grow]}>{other.seller.name}</Text>
                          <Text style={text.price}>
                            {formatMoney(startingChoice(other).priceMinor, locale)}
                          </Text>
                        </Pressable>
                      ))
                  : null}
              </Card>
            ) : null}
            {buying && item.offers.every((o) => o.availableQuantity === 0) ? (
              <StockAlertCard slug={slug} />
            ) : null}
            {item.specs?.length ? (
              <>
                <Text style={text.heading}>{t.specs.title}</Text>
                <Card>
                  {item.specs.map((spec) => (
                    <View key={spec.key} style={styles.specRow}>
                      <Text style={[text.muted, styles.specLabel]}>{t.specs[spec.key]}</Text>
                      <Text style={[text.body, styles.grow]}>{spec.value}</Text>
                    </View>
                  ))}
                  <Text style={text.muted}>{t.specs.note}</Text>
                </Card>
              </>
            ) : null}
            <ProductQuestions slug={slug} />
            <Text style={text.heading}>{t.reviews.title}</Text>
            {reviews.data ? (
              <>
                <Card>
                  <RatingSummary summary={reviews.data.summary} />
                </Card>
                {reviews.data.items.slice(0, 3).map((review) => (
                  <PublicReviewItem key={review.id} review={review} />
                ))}
                {reviews.data.summary.count > 3 ? (
                  <Button
                    label={fill(t.reviews.seeAll, { n: reviews.data.summary.count })}
                    variant="secondary"
                    onPress={() => router.push(`/reviews/${slug}`)}
                  />
                ) : null}
              </>
            ) : null}
            {deals.length > 0 ? (
              <>
                <Text style={text.heading}>
                  {say(locale, [
                    'Autres promos de cette boutique',
                    'عروض أخرى من هذا المتجر',
                    'More deals from this shop',
                  ])}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.similar}
                >
                  {deals.map((other) => (
                    <ProductCard key={other.id} product={other} compact />
                  ))}
                </ScrollView>
              </>
            ) : null}
            <SponsoredRow items={sponsored} />
            {others.length > 0 ? (
              <>
                <Text style={text.heading}>{t.product.similar}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.similar}
                >
                  {others.map((other) => (
                    <ProductCard key={other.id} product={other} compact />
                  ))}
                </ScrollView>
              </>
            ) : null}
            <ReportProduct slug={slug} />
          </>
        ) : null}
      </Screen>
      {item && buying && offer ? (
        <View style={styles.bar}>
          <View style={styles.barPrice}>
            <Text
              style={[styles.barAmount, barSaving !== null && styles.barPromo]}
              numberOfLines={1}
            >
              {formatMoney(itemPrice, locale)}
            </Text>
            {barSaving !== null ? (
              // « −32 % · −190 DA » (canvas AUSBq5b2AN5nG175oMzi8v), single pieces only.
              <Text style={styles.barDeal} numberOfLines={1}>
                −{barSaving.percent} % · −{formatMoney(barSaving.amount, locale)}
              </Text>
            ) : null}
            <Text
              style={
                !sellable
                  ? text.muted
                  : !offer.preorder && isLowStock(offer.availableQuantity)
                    ? [styles.barStock, styles.barLow]
                    : styles.barStock
              }
              numberOfLines={1}
            >
              {offer.preorder
                ? t.preorder.badge
                : sellable
                  ? say(locale, stockWords(offer.availableQuantity))
                  : t.product.outOfStock}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={adding !== null || !sellable}
            onPress={() => void addToCart(offer.id)}
            style={[styles.pill, styles.pillAdd, styles.barPill, !sellable && styles.off]}
          >
            <Text style={styles.pillText} numberOfLines={2}>
              {added === offer.id
                ? say(locale, ['Ajouté ✓', 'أُضيف ✓', 'Added ✓'])
                : offer.preorder
                  ? t.preorder.add
                  : t.product.add}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={adding !== null || !sellable}
            onPress={() => void buyNow(offer.id)}
            style={[styles.pill, styles.pillBuy, styles.barPill, !sellable && styles.off]}
          >
            <Text style={styles.pillText}>{buyLabel}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  barPromo: { color: '#b00d33' },
  bigPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  bigPrice: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  bigRegular: { fontSize: 15, color: colors.muted, textDecorationLine: 'line-through' },
  bigCut: { fontSize: 15, fontWeight: '800', color: '#b00d33' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  infoIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  barDeal: { color: '#b00d33', fontSize: 12, fontWeight: '700' },
  addedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addedButton: { flex: 1 },
  page: { flex: 1 },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 24,
  },
  headShop: { flexShrink: 1 },
  headStars: { marginStart: 'auto' },
  shopLine: { fontSize: 14, fontWeight: '700', color: colors.primary, minHeight: 24 },
  headTitle: { fontSize: 20, fontWeight: '700', color: colors.ink, lineHeight: 27 },
  inStock: { fontSize: 15, fontWeight: '800', color: colors.success },
  lowStock: { fontSize: 15, fontWeight: '800', color: colors.warning },
  barLow: { color: colors.warning },
  pill: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pillAdd: { backgroundColor: colors.amber },
  pillBuy: { backgroundColor: '#f07b1e' },
  pillText: { color: colors.amberInk, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  bar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  barPill: { minHeight: 46 },
  barPrice: { minWidth: 84, maxWidth: 120 },
  barAmount: { fontSize: 18, fontWeight: '800', color: colors.ink },
  barStock: { fontSize: 12, fontWeight: '700', color: colors.success },
  off: { opacity: 0.45 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  othersHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  promo: { fontSize: 13, fontWeight: '700', color: colors.danger },
  regular: { color: colors.muted, textDecorationLine: 'line-through', fontWeight: '400' },
  gap: { gap: 4 },
  specRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  specLabel: { width: 120 },
  grow: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  quantity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  packs: { gap: 8 },
  pack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  packOn: { borderWidth: 2, borderColor: colors.primary },
  packPrice: { fontSize: 16, fontWeight: '800', color: colors.ink },
  similar: { gap: 12, paddingVertical: 2 },
  // A full-size touch target (44 pt), not just the line of text.
  sellerLink: { minHeight: 44, justifyContent: 'center' },
});
