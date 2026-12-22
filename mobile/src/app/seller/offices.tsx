import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import {
  Button,
  Card,
  Empty,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import type { ShippingOffice } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/**
 * « Bureaux d'expédition » (owner, 2026-12-19): the shop's courier offices with their Google Maps
 * link. One is picked on each order collected at an office; the client sees it and its map.
 */
export default function SellerOfficesScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const list = useRequest('seller-offices', () =>
    session.request<{ items: ShippingOffice[] }>('/api/v1/seller/shipping-offices'),
  );
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const offices = list.data?.items ?? [];

  async function add() {
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/shipping-offices', {
        body: {
          name: name.trim(),
          ...(address.trim() ? { address: address.trim() } : {}),
          ...(mapsUrl.trim() ? { mapsUrl: mapsUrl.trim() } : {}),
        },
      });
      setName('');
      setAddress('');
      setMapsUrl('');
      await list.reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/shipping-offices/${id}`, { method: 'DELETE' });
      await list.reload();
    } catch (error) {
      setFailure(errorCode(error));
    }
  }

  return (
    <Screen>
      <ScreenHeader
        subtitle={words(
          'Les bureaux du transporteur où vos clients retirent leurs colis. Sur chaque commande « retrait au bureau », choisissez le bureau : le client voit son nom, son adresse et le lien Google Maps.',
          'مكاتب شركة التوصيل التي يستلم منها زبائنك طرودهم. في كل طلب «استلام من المكتب» اختر المكتب: يرى الزبون اسمه وعنوانه ورابط خرائط Google.',
          'The courier offices where your customers collect their parcels. On each « office pickup » order, pick the office: the customer sees its name, address and Google Maps link.',
        )}
      />
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void list.reload()}
      />
      {list.data && offices.length === 0 ? (
        <Empty
          icon="business-outline"
          text={words(
            'Aucun bureau pour le moment : ajoutez le premier ci-dessous.',
            'لا يوجد مكتب بعد: أضف الأول أدناه.',
            'No office yet: add the first one below.',
          )}
        />
      ) : null}
      {offices.map((office) => (
        <Card key={office.id}>
          <Text style={text.heading}>{office.name}</Text>
          {office.address ? <Text style={text.body}>{office.address}</Text> : null}
          <View style={styles.row}>
            {office.mapsUrl ? (
              <Button
                label="Google Maps"
                variant="secondary"
                onPress={() => void Linking.openURL(office.mapsUrl ?? '')}
              />
            ) : null}
            <Button
              label={words('Supprimer', 'حذف', 'Remove')}
              variant="secondary"
              onPress={() => void remove(office.id)}
            />
          </View>
        </Card>
      ))}
      {offices.length < 30 ? (
        <Card>
          <Text style={text.heading}>
            {words('Ajouter un bureau', 'إضافة مكتب', 'Add an office')}
          </Text>
          <Field
            label={words('Nom', 'الاسم', 'Name')}
            value={name}
            onChangeText={setName}
            placeholder="Yalidine Sour"
            maxLength={120}
          />
          <Field
            label={words('Adresse (facultative)', 'العنوان (اختياري)', 'Address (optional)')}
            value={address}
            onChangeText={setAddress}
            maxLength={300}
          />
          <Field
            label={words('Lien Google Maps', 'رابط خرائط Google', 'Google Maps link')}
            value={mapsUrl}
            onChangeText={setMapsUrl}
            placeholder="https://maps.app.goo.gl/…"
            autoCapitalize="none"
            keyboardType="url"
            maxLength={500}
          />
          <Text style={text.muted}>
            {words(
              'Dans Google Maps : ouvrez le bureau, « Partager », puis « Copier le lien ».',
              'في خرائط Google: افتح المكتب، ثم «مشاركة»، ثم «نسخ الرابط».',
              'In Google Maps: open the office, « Share », then « Copy link ».',
            )}
          </Text>
          {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
          <Button
            label={words('Ajouter', 'إضافة', 'Add')}
            busy={busy}
            disabled={name.trim().length < 2}
            onPress={() => void add()}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
