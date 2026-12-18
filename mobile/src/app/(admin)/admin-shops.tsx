import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import {
  Button,
  Card,
  Checkbox,
  Empty,
  Field,
  LoadState,
  Notice,
  Screen,
  text,
} from '@/components/ui';
import { say, type ShopApplication } from '@/lib/admin';
import { errorCode } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { useRequest } from '@/lib/use-request';

/** Shops waiting for approval: their details, then approve (both documents checked) or refuse. */
export default function AdminShops() {
  const { locale } = useI18n();
  const session = useSession();
  const list = useRequest('admin-shops', () =>
    session.request<{ items: ShopApplication[] }>('/api/v1/admin/sellers'),
  );
  const items = list.data?.items ?? [];
  return (
    <Screen refreshing={list.loading} onRefresh={() => void list.reload()}>
      <LoadState
        loading={list.loading && !list.data}
        error={list.data ? undefined : list.error}
        onRetry={() => void list.reload()}
      />
      {list.data && items.length === 0 ? (
        <Empty
          icon="checkmark-done-outline"
          text={say(
            locale,
            'Aucune boutique à valider.',
            'لا توجد متاجر للتحقق.',
            'No shop to approve.',
          )}
        />
      ) : null}
      {items.map((shop) => (
        <Application key={shop.sellerId} shop={shop} onDone={() => void list.reload()} />
      ))}
    </Screen>
  );
}

function Application({
  shop,
  onDone,
}: {
  readonly shop: ShopApplication;
  readonly onDone: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [register, setRegister] = useState(false);
  const [taxId, setTaxId] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const legal = shop.legal;

  async function review(decision: 'APPROVE' | 'REJECT') {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(`/api/v1/admin/sellers/${shop.sellerId}/review`, {
        body:
          decision === 'REJECT'
            ? { decision, reason: reason.trim() }
            : legal
              ? { decision, checks: { register: true, taxId: true } }
              : { decision },
      });
      onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>{shop.name}</Text>
      <Text style={text.muted}>
        {shop.email} · {formatDate(shop.createdAt, locale)}
      </Text>
      {shop.descriptionFr ? <Text style={text.body}>{shop.descriptionFr}</Text> : null}
      {legal ? (
        <View style={styles.legal}>
          <Text style={text.body}>{legal.legalName}</Text>
          <Text style={text.muted}>
            {say(locale, 'Registre', 'السجل', 'Register')} : {legal.registerKind}{' '}
            {legal.registerNumber}
          </Text>
          <Text style={text.muted}>NIF : {legal.taxId}</Text>
          <Text style={text.muted}>{legal.address}</Text>
        </View>
      ) : (
        <Text style={text.muted}>
          {say(
            locale,
            'Informations légales pas encore remplies.',
            'المعلومات القانونية غير مملوءة بعد.',
            'Legal details not filled in yet.',
          )}
        </Text>
      )}
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {refusing ? (
        <>
          <Field
            label={say(locale, 'Motif du refus', 'سبب الرفض', 'Reason for refusal')}
            value={reason}
            onChangeText={setReason}
            maxLength={500}
            multiline
          />
          <Button
            label={say(locale, 'Confirmer le refus', 'تأكيد الرفض', 'Confirm refusal')}
            variant="danger"
            busy={busy}
            disabled={busy || reason.trim().length < 3}
            onPress={() => void review('REJECT')}
          />
          <Button
            label={t.common.back}
            variant="secondary"
            disabled={busy}
            onPress={() => setRefusing(false)}
          />
        </>
      ) : (
        <>
          {legal ? (
            <>
              <Checkbox
                checked={register}
                label={say(
                  locale,
                  'J’ai vérifié le registre (RC, carte artisan ou auto-entrepreneur).',
                  'تحققت من السجل (تجاري، حرفي أو مقاول ذاتي).',
                  'I checked the register (trade, craft or self-employed).',
                )}
                onToggle={() => setRegister((value) => !value)}
              />
              <Checkbox
                checked={taxId}
                label={say(
                  locale,
                  'J’ai vérifié le NIF.',
                  'تحققت من رقم التعريف الجبائي.',
                  'I checked the tax ID.',
                )}
                onToggle={() => setTaxId((value) => !value)}
              />
            </>
          ) : null}
          <Button
            label={say(locale, 'Valider la boutique', 'قبول المتجر', 'Approve the shop')}
            busy={busy}
            disabled={busy || (legal ? !register || !taxId : false)}
            why={
              !legal
                ? null
                : !register || !taxId
                  ? say(
                      locale,
                      'Cochez les deux vérifications.',
                      'أكّد التحققين.',
                      'Tick both checks.',
                    )
                  : null
            }
            onPress={() => void review('APPROVE')}
          />
          <Button
            label={say(locale, 'Refuser', 'رفض', 'Refuse')}
            variant="secondary"
            disabled={busy}
            onPress={() => setRefusing(true)}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({ legal: { gap: 2 } });
