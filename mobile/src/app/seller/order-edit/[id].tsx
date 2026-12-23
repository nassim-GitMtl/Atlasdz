import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ShopOrderForm, type EditedOrder } from '@/components/shop-order-form';
import { LoadState, Screen, ScreenHeader } from '@/components/ui';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { itemsEditable, orderLines, orderOffers } from '@/lib/shop-order';
import type { CatalogEntry, SellerOffer, SellerOrder } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Modifier la commande »: products and prices until shipping, the address until delivery. */
export default function EditShopOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale } = useI18n();
  const session = useSession();
  const path = `/api/v1/seller/orders/${encodeURIComponent(id)}`;
  const load = useRequest(`shop-order-edit:${id}`, () =>
    Promise.all([
      session.request<SellerOrder>(path),
      session.request<{ items: SellerOffer[] }>('/api/v1/seller/offers'),
      session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
      session
        .request<{ parcel: unknown }>(`${path}/parcel`)
        .then((data) => data.parcel)
        .catch(() => null),
    ]),
  );
  const ready = useMemo(() => {
    if (!load.data) return null;
    const [order, offers, products, parcel] = load.data;
    const { snapshot } = order;
    const say = (fr: string, ar: string, en: string) =>
      locale === 'ar' ? ar : locale === 'en' ? en : fr;
    const edited: EditedOrder = {
      id: order.id,
      version: order.version,
      lines: orderLines(order),
      titles: Object.fromEntries(
        snapshot.items.map((item) => [item.offerId, localized(item.title, locale)]),
      ),
      discount: snapshot.shopDiscount
        ? snapshot.shopDiscount.percentOff === null
          ? { kind: 'AMOUNT', value: snapshot.shopDiscount.amountMinor }
          : { kind: 'PERCENT', value: snapshot.shopDiscount.percentOff }
        : null,
      feeMinor: snapshot.shippingFeeMinor,
      totalMinor: snapshot.totalMinor,
      contact: order.deliveryContact ?? { recipientName: '', phone: '' },
      placeName: snapshot.deliveryRate
        ? `${localized(snapshot.deliveryRate.destination.name, locale)} · ${
            snapshot.deliveryRate.mode === 'STOP_DESK'
              ? say('au bureau', 'في المكتب', 'at the office')
              : say('à domicile', 'إلى المنزل', 'to the door')
          }`
        : '',
      itemsEditable: itemsEditable(order, parcel !== null),
    };
    return { order: edited, offers: orderOffers(offers.items, products.items, locale) };
  }, [load.data, locale]);
  return (
    <Screen>
      <ScreenHeader
        subtitle={
          locale === 'ar'
            ? 'غيّر المنتجات أو الخصم أو التوصيل. يتم إعلام الزبون.'
            : locale === 'en'
              ? 'Change the items, discount or delivery. The client is told.'
              : 'Changez les articles, la remise ou la livraison. Le client est prévenu.'
        }
      />
      <LoadState
        loading={load.loading && !load.data}
        error={load.data ? undefined : load.error}
        onRetry={() => void load.reload()}
      />
      {ready ? <ShopOrderForm offers={ready.offers} order={ready.order} /> : null}
    </Screen>
  );
}
