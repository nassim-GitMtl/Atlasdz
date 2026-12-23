import { useMemo } from 'react';
import { ShopOrderForm } from '@/components/shop-order-form';
import { LoadState, Screen, ScreenHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { deliveryPlaces, orderOffers } from '@/lib/shop-order';
import type {
  CatalogEntry,
  DeliveryDestination,
  SellerDeliveryRate,
  SellerOffer,
} from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** « Nouvelle commande »: a sale received by phone, WhatsApp, social media or in the shop. */
export default function NewShopOrderScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const load = useRequest('shop-order-new', () =>
    Promise.all([
      session.request<{ items: SellerOffer[] }>('/api/v1/seller/offers'),
      session.request<{ items: CatalogEntry[] }>('/api/v1/seller/products/catalog'),
      session.request<{ items: DeliveryDestination[] }>('/api/v1/delivery/destinations'),
      session.request<{ items: SellerDeliveryRate[] }>('/api/v1/seller/delivery'),
    ]),
  );
  const ready = useMemo(
    () =>
      load.data && {
        offers: orderOffers(load.data[0].items, load.data[1].items, locale),
        places: deliveryPlaces(load.data[2].items, load.data[3].items, locale),
      },
    [load.data, locale],
  );
  return (
    <Screen>
      <ScreenHeader
        subtitle={
          locale === 'ar'
            ? 'بيع عبر الهاتف أو واتساب أو مواقع التواصل أو في المحل: ينضم إلى طلباتك.'
            : locale === 'en'
              ? 'A sale by phone, WhatsApp, social media or in the shop: it joins your orders.'
              : 'Une vente reçue par téléphone, WhatsApp, réseaux ou en boutique : elle rejoint vos commandes.'
        }
      />
      <LoadState
        loading={load.loading && !load.data}
        error={load.data ? undefined : load.error}
        onRetry={() => void load.reload()}
      />
      {ready ? <ShopOrderForm offers={ready.offers} places={ready.places} /> : null}
    </Screen>
  );
}
