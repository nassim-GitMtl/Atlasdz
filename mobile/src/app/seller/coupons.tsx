import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DayField } from '@/components/day-field';
import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  Segmented,
  text,
} from '@/components/ui';
import { errorCode } from '@/lib/api';
import {
  COUPON_DURATIONS,
  COUPONS_PER_SELLER,
  couponInput,
  couponState,
  type CouponDuration,
} from '@/lib/coupons';
import { algiersDay } from '@/lib/promotion';
import { fill, formatDate, formatMoney } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage, type Strings } from '@/lib/strings';
import type { SellerCoupon } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

const failureText = (t: Strings, code: string, full: boolean) =>
  code === 'VALIDATION_FAILED'
    ? t.coupons.invalid
    : code === 'ACCOUNT_CONFLICT'
      ? t.coupons.exists
      : code === 'RATE_LIMITED' && full
        ? t.coupons.limit
        : errorMessage(t, code);

/** The shop's discount codes: a percentage off its items, funded by the shop (owner only). */
export default function SellerCouponsScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  // The new-code form opens from « + Nouveau code » (redesign 2026-12-22).
  const [creating, setCreating] = useState(false);
  const newLabel =
    locale === 'ar' ? '+ رمز جديد' : locale === 'en' ? '+ New code' : '+ Nouveau code';
  const coupons = useRequest('seller-coupons', () =>
    session.request<{ items: SellerCoupon[] }>('/api/v1/seller/coupons'),
  );
  const items = coupons.data?.items ?? [];
  const full = items.length >= COUPONS_PER_SELLER;
  return (
    <Screen refreshing={coupons.loading && !!coupons.data} onRefresh={() => void coupons.reload()}>
      <ScreenHeader subtitle={t.coupons.intro} />
      <LoadState
        loading={coupons.loading && !coupons.data}
        error={coupons.data ? undefined : coupons.error}
        onRetry={() => void coupons.reload()}
      />
      {coupons.data && !full && !creating ? (
        <Button variant="strong" label={newLabel} onPress={() => setCreating(true)} />
      ) : null}
      {coupons.data && full ? <Notice tone="info">{t.coupons.limit}</Notice> : null}
      {coupons.data && !full && creating ? (
        <NewCouponCard
          full={full}
          onDone={() => {
            setCreating(false);
            void coupons.reload();
          }}
        />
      ) : null}
      {coupons.data && items.length === 0 && !creating ? (
        <Empty icon="pricetag-outline" text={t.coupons.empty} />
      ) : null}
      {items.map((coupon) => (
        <CouponCard key={coupon.id} coupon={coupon} onDone={() => void coupons.reload()} />
      ))}
      {items.length > 0 ? <Text style={text.muted}>{t.coupons.keepNote}</Text> : null}
    </Screen>
  );
}

function CouponCard({
  coupon,
  onDone,
}: {
  readonly coupon: SellerCoupon;
  readonly onDone: () => void;
}) {
  const { t, locale } = useI18n();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const state = couponState(coupon);

  async function toggle() {
    setBusy(true);
    setFailure(null);
    try {
      await session.request(
        `/api/v1/seller/coupons/${coupon.id}/${coupon.active ? 'disable' : 'enable'}`,
        { method: 'POST' },
      );
      onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  const details = [
    coupon.maxUses === null
      ? fill(t.coupons.uses, { count: coupon.usedCount })
      : fill(t.coupons.usesOf, { count: coupon.usedCount, max: coupon.maxUses }),
    coupon.minSubtotalMinor > 0
      ? fill(t.coupons.from, { amount: formatMoney(coupon.minSubtotalMinor, locale) })
      : null,
    coupon.endsAt ? fill(t.coupons.until, { date: formatDate(coupon.endsAt, locale) }) : null,
  ].filter((line): line is string => line !== null);

  return (
    <Card>
      <View style={styles.row}>
        <Text style={[text.heading, styles.code]} numberOfLines={1}>
          {coupon.automatic ? t.coupons.automaticLabel : coupon.code}
        </Text>
        <Text style={text.price}>
          {coupon.percentOff !== null
            ? `−${coupon.percentOff} %`
            : `−${formatMoney(coupon.amountOffMinor ?? 0, locale)}`}
        </Text>
      </View>
      <View style={styles.row}>
        <Badge
          label={t.coupons[state]}
          tone={state === 'active' ? 'good' : state === 'disabled' ? 'neutral' : 'wait'}
        />
      </View>
      <Text style={text.muted}>{details.join(' · ')}</Text>
      {failure ? <Notice tone="error">{failureText(t, failure, false)}</Notice> : null}
      <Button
        label={coupon.active ? t.coupons.disable : t.coupons.enable}
        variant="secondary"
        busy={busy}
        onPress={() => void toggle()}
      />
    </Card>
  );
}

function NewCouponCard({ full, onDone }: { readonly full: boolean; readonly onDone: () => void }) {
  const { t, locale } = useI18n();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const session = useSession();
  const [automatic, setAutomatic] = useState(true);
  const [code, setCode] = useState('');
  const [percent, setPercent] = useState('');
  const [amount, setAmount] = useState('');
  const [minimum, setMinimum] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [days, setDays] = useState<CouponDuration>(null);
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const input = couponInput({ automatic, code, percent, amount, minimum, maxUses, days, until });
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setCreated(null);
  };

  async function create() {
    if (!input) return;
    setBusy(true);
    setFailure(null);
    try {
      await session.request('/api/v1/seller/coupons', { body: input });
      setCreated(input.code ?? '−' + String(input.percentOff ?? '') + ' %');
      setCode('');
      setPercent('');
      setAmount('');
      setMinimum('');
      setMaxUses('');
      setDays(null);
      setUntil('');
      onDone();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>{t.coupons.newTitle}</Text>
      <Segmented<'auto' | 'code'>
        options={[
          ['auto', words('Automatique', 'تلقائي', 'Automatic')],
          ['code', words('Avec code', 'برمز', 'With a code')],
        ]}
        value={automatic ? 'auto' : 'code'}
        onChange={(value) => {
          setAutomatic(value === 'auto');
          setCreated(null);
        }}
      />
      <Text style={text.muted}>
        {automatic
          ? words(
              'Appliquée à tous les clients sans code, et affichée sur vos produits.',
              'يُطبق على كل الزبائن دون رمز ويظهر على منتجاتك.',
              'Applied to every customer without a code, and shown on your products.',
            )
          : words(
              'Un code à partager (WhatsApp, Facebook), saisi par le client.',
              'رمز للمشاركة (واتساب، فيسبوك) يُدخله الزبون.',
              'A code to share (WhatsApp, Facebook), typed by the customer.',
            )}
      </Text>
      {automatic ? null : (
        <Field
          label={t.coupons.code}
          value={code}
          onChangeText={edit((value) => setCode(value.toUpperCase()))}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
        />
      )}
      {automatic || amount.trim() === '' ? (
        <Field
          label={t.coupons.percent}
          value={percent}
          onChangeText={edit(setPercent)}
          keyboardType="number-pad"
          maxLength={2}
        />
      ) : null}
      {automatic ? null : (
        <Field
          label={words(
            'Ou un montant (DZD) à la place du %',
            'أو مبلغ (د.ج) بدل النسبة',
            'Or an amount (DZD) instead of %',
          )}
          value={amount}
          onChangeText={edit(setAmount)}
          keyboardType="decimal-pad"
          maxLength={12}
        />
      )}
      <Field
        label={t.coupons.minimum}
        value={minimum}
        onChangeText={edit(setMinimum)}
        keyboardType="decimal-pad"
      />
      <Field
        label={t.coupons.maxUses}
        value={maxUses}
        onChangeText={edit(setMaxUses)}
        keyboardType="number-pad"
        maxLength={6}
      />
      <Text style={text.body}>{t.coupons.ends}</Text>
      <Segmented<string>
        options={COUPON_DURATIONS.map((value) => [
          String(value),
          value === null ? t.coupons.noEnd : fill(t.coupons.days, { days: value }),
        ])}
        value={until ? '' : String(days)}
        onChange={(value) => {
          setDays(value === 'null' ? null : (Number(value) as CouponDuration));
          setUntil('');
          setCreated(null);
        }}
      />
      <DayField
        label={words('Ou jusqu’au (inclus)', 'أو حتى يوم (ضمنًا)', 'Or until (included)')}
        value={until}
        min={algiersDay(new Date().toISOString())}
        onChange={edit(setUntil)}
      />
      {created ? (
        <Notice tone="success">{fill(t.coupons.created, { code: created })}</Notice>
      ) : null}
      {failure ? <Notice tone="error">{failureText(t, failure, full)}</Notice> : null}
      <Button
        label={t.coupons.create}
        busy={busy}
        disabled={!input}
        why={
          !automatic && !/^[A-Z0-9]{4,20}$/.test(code.trim().toUpperCase())
            ? locale === 'ar'
              ? 'الرمز: من 4 إلى 20 حرفًا أو رقمًا.'
              : locale === 'en'
                ? 'Code: 4 to 20 letters or digits.'
                : 'Code : 4 à 20 lettres ou chiffres.'
            : locale === 'ar'
              ? 'التخفيض: من 1 إلى 90٪؛ تحقق من الحد الأدنى وعدد الاستعمالات.'
              : locale === 'en'
                ? 'Discount: 1 to 90%; check the minimum and the number of uses.'
                : 'Réduction : de 1 à 90 % ; vérifiez le minimum et le nombre d’utilisations.'
        }
        onPress={() => void create()}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  code: { flex: 1, letterSpacing: 1 },
});
