import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ExpenseForm } from '@/components/expense-form';
import { Text } from '@/components/text';
import { Button, Card, LoadState, Notice, Screen, Section, text } from '@/components/ui';
import { barShares, EXPENSE_LABELS, marginPercent, moneyLines } from '@/lib/accounts';
import { errorCode } from '@/lib/api';
import { addMonths } from '@/lib/calendar';
import { withVariant } from '@/lib/collections';
import { dayText, formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { algiersDay } from '@/lib/promotion';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors, radius } from '@/lib/theme';
import type { Accounts, ExpenseCategory, Locale } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

const monthName = (month: string, locale: Locale, style: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ', {
    month: style,
    ...(style === 'long' ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

/** The tallest bar. */
const BAR = 100;
const barHeight = (share: number) => Math.max(3, Math.round(Math.abs(share) * BAR));

/** « Bilan » (owner, 2026-12-24): what the shop sold, spent and really earned, month by month. */
export default function AccountsScreen() {
  const { t, locale } = useI18n();
  const session = useSession();
  const thisMonth = algiersDay(new Date().toISOString()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const data = useRequest(`seller-accounts:${month}`, () =>
    session.request<Accounts>(`/api/v1/seller/accounts?month=${month}`),
  );
  const { reload } = data;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const [adding, setAdding] = useState<ExpenseCategory | 'ANY' | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const words = (fr: string, ar: string, en: string) => say(locale, [fr, ar, en]);
  const accounts = data.data;

  async function remove(id: string) {
    setRemoving(id);
    setFailure(null);
    try {
      await session.request(`/api/v1/seller/accounts/expenses/${id}`, { method: 'DELETE' });
      await reload();
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setRemoving(null);
    }
  }

  const arrow = (step: -1 | 1) => {
    const off = step === 1 && month >= thisMonth;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          step < 0
            ? words('Mois précédent', 'الشهر السابق', 'Previous month')
            : words('Mois suivant', 'الشهر التالي', 'Next month')
        }
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => setMonth(addMonths(month, step))}
        style={[styles.arrow, off && { opacity: 0.35 }]}
      >
        <Ionicons
          name={step < 0 === (locale === 'ar') ? 'chevron-forward' : 'chevron-back'}
          size={22}
          color="#fff"
        />
      </Pressable>
    );
  };
  const margin = accounts ? marginPercent(accounts.profitMinor, accounts.salesMinor) : null;
  const shares = barShares((accounts?.trend ?? []).map((item) => item.profitMinor));
  // One scale above and below the line.
  const lowest = Math.min(0, ...shares);
  const below = lowest < 0;

  return (
    <Screen refreshing={data.loading && !!accounts} onRefresh={() => void reload()}>
      <View style={styles.hero}>
        <View style={styles.monthRow}>
          {arrow(-1)}
          <Text accessibilityRole="header" style={styles.month}>
            {monthName(month, locale)}
          </Text>
          {arrow(1)}
        </View>
        <Text style={styles.heroLabel}>
          {accounts && accounts.profitMinor < 0
            ? words('Perte', 'خسارة', 'Loss')
            : words('Bénéfice', 'الربح', 'Profit')}
          {accounts?.current ? words(' à ce jour', ' حتى اليوم', ' so far') : ''}
        </Text>
        <Text style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
          {accounts ? formatMoney(accounts.profitMinor, locale) : '—'}
        </Text>
        {accounts ? (
          <Text style={styles.heroLabel}>
            {margin === null
              ? words(
                  'Pas encore de vente livrée',
                  'لا توجد مبيعات مسلّمة بعد',
                  'No delivered sale yet',
                )
              : words(
                  `sur ${formatMoney(accounts.salesMinor, locale)} de ventes · ${margin} %`,
                  `من مبيعات ${formatMoney(accounts.salesMinor, locale)} · ${margin}%`,
                  `on ${formatMoney(accounts.salesMinor, locale)} of sales · ${margin}%`,
                )}
          </Text>
        ) : null}
      </View>
      <LoadState
        loading={data.loading && !accounts}
        error={accounts ? undefined : data.error}
        onRetry={() => void reload()}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {accounts ? (
        <>
          {accounts.missingCostPieces > 0 ? (
            <Card>
              <Notice>
                {words(
                  `${accounts.missingCostPieces} pièce(s) vendue(s) sans prix d’achat : le bénéfice affiché est trop haut.`,
                  `${accounts.missingCostPieces} قطعة مباعة دون سعر شراء: الربح المعروض أعلى من الحقيقي.`,
                  `${accounts.missingCostPieces} piece(s) sold without a purchase price: the profit shown is too high.`,
                )}
              </Notice>
              <Button
                variant="strong"
                label={words(
                  'Ajouter mes prix d’achat',
                  'إضافة أسعار الشراء',
                  'Add my purchase prices',
                )}
                onPress={() => router.push('/seller/costs')}
              />
            </Card>
          ) : null}
          <Card>
            {moneyLines(accounts).map((line) => (
              <View key={line.key} style={styles.line}>
                <Text style={[text.body, styles.grow]}>{say(locale, line.words)}</Text>
                <Text style={line.minor < 0 ? styles.minus : styles.plus}>
                  {formatMoney(line.minor, locale)}
                </Text>
              </View>
            ))}
            <View style={[styles.line, styles.total]}>
              <Text style={[text.heading, styles.grow]}>
                {words('Ce qu’il vous reste', 'ما يبقى لك', 'What you keep')}
              </Text>
              <Text style={[styles.totalValue, accounts.profitMinor < 0 && styles.loss]}>
                {formatMoney(accounts.profitMinor, locale)}
              </Text>
            </View>
            <Text style={text.muted}>
              {words(
                'La livraison payée par vos clients va au transporteur : elle n’est pas comptée.',
                'ثمن التوصيل الذي يدفعه الزبائن يذهب لشركة التوصيل: لا يُحتسب هنا.',
                'Delivery paid by customers goes to the carrier: it is not counted.',
              )}
            </Text>
          </Card>
          <Section
            title={words('Bénéfice des 6 derniers mois', 'ربح آخر 6 أشهر', 'Profit, last 6 months')}
          >
            <Card>
              <View style={styles.chart}>
                {accounts.trend.map((item, index) => {
                  const share = shares[index] ?? 0;
                  const on = item.month === month;
                  return (
                    <Pressable
                      key={item.month}
                      accessibilityRole="button"
                      accessibilityLabel={`${monthName(item.month, locale)}, ${formatMoney(item.profitMinor, locale)}`}
                      onPress={() => setMonth(item.month)}
                      style={styles.column}
                    >
                      <View style={styles.up}>
                        {share > 0 ? (
                          <View
                            style={[
                              styles.bar,
                              styles.barUp,
                              { height: barHeight(share) },
                              !on && styles.barOff,
                            ]}
                          />
                        ) : null}
                      </View>
                      <View style={styles.base} />
                      {below ? (
                        <View style={[styles.down, { height: barHeight(lowest) }]}>
                          {share < 0 ? (
                            <View
                              style={[
                                styles.bar,
                                styles.barDown,
                                { height: barHeight(share) },
                                !on && styles.barOff,
                              ]}
                            />
                          ) : null}
                        </View>
                      ) : null}
                      <Text style={[styles.tick, on && styles.tickOn]} numberOfLines={1}>
                        {monthName(item.month, locale, 'short')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={text.muted}>
                {words(
                  'Touchez un mois pour voir son détail.',
                  'اضغط على شهر لعرض تفاصيله.',
                  'Tap a month to see its details.',
                )}
              </Text>
            </Card>
          </Section>
          <Section title={words('Votre activité', 'نشاطك', 'Your activity')}>
            <View style={styles.facts}>
              <Fact
                label={words('Commandes livrées', 'طلبات مسلّمة', 'Orders delivered')}
                value={String(accounts.orders)}
              />
              <Fact
                label={words('Colis non livrés', 'طرود غير مسلّمة', 'Not delivered')}
                value={String(accounts.failedOrders)}
              />
              <Fact
                label={words('Panier moyen', 'متوسط السلة', 'Average order')}
                value={
                  accounts.orders > 0
                    ? formatMoney(
                        Math.round(accounts.salesMinor / accounts.orders / 100) * 100,
                        locale,
                      )
                    : '—'
                }
              />
              <Fact
                label={words('Argent en route', 'أموال في الطريق', 'Money on the way')}
                value={formatMoney(accounts.pending.amountMinor, locale)}
                note={words(
                  `${accounts.pending.orders} commande(s)`,
                  `${accounts.pending.orders} طلب`,
                  `${accounts.pending.orders} order(s)`,
                )}
              />
              <Fact
                label={words(
                  'Stock au prix d’achat',
                  'المخزون بسعر الشراء',
                  'Stock at purchase price',
                )}
                value={formatMoney(accounts.stock.costMinor, locale)}
                note={
                  accounts.stock.missingCostOffers > 0
                    ? words(
                        `${accounts.stock.missingCostOffers} produit(s) sans prix`,
                        `${accounts.stock.missingCostOffers} منتج دون سعر`,
                        `${accounts.stock.missingCostOffers} without a price`,
                      )
                    : undefined
                }
              />
              <Fact
                label={words(
                  'Stock au prix de vente',
                  'المخزون بسعر البيع',
                  'Stock at selling price',
                )}
                value={formatMoney(accounts.stock.salesMinor, locale)}
              />
            </View>
          </Section>
          <Section title={words('Dépenses du mois', 'مصاريف الشهر', 'Expenses this month')}>
            {accounts.freeDeliveryOrders > 0 &&
            !accounts.expenses.some((item) => item.category === 'DELIVERY') ? (
              <Card>
                <Text style={text.body}>
                  {words(
                    `${accounts.freeDeliveryOrders} commande(s) en livraison gratuite : ajoutez ce que vous avez payé au transporteur.`,
                    `${accounts.freeDeliveryOrders} طلب بتوصيل مجاني: أضف ما دفعته لشركة التوصيل.`,
                    `${accounts.freeDeliveryOrders} order(s) with free delivery: add what you paid the carrier.`,
                  )}
                </Text>
                <Button
                  variant="secondary"
                  label={words('Ajouter ces frais', 'إضافة هذه المصاريف', 'Add these costs')}
                  onPress={() => setAdding('DELIVERY')}
                />
              </Card>
            ) : null}
            {adding ? (
              <ExpenseForm
                key={adding}
                start={adding === 'ANY' ? null : adding}
                onCancel={() => setAdding(null)}
                onDone={async () => {
                  setAdding(null);
                  await reload();
                }}
              />
            ) : (
              <Button
                label={words('+ Ajouter une dépense', '+ إضافة مصروف', '+ Add an expense')}
                onPress={() => setAdding('ANY')}
              />
            )}
            {accounts.expenses.length > 0 ? (
              <Card>
                {accounts.expenses.map((item) => (
                  <View key={item.id} style={styles.line}>
                    <View style={styles.grow}>
                      <Text style={text.body}>{say(locale, EXPENSE_LABELS[item.category])}</Text>
                      <Text style={text.muted}>
                        {item.monthly
                          ? words('Chaque mois', 'كل شهر', 'Every month')
                          : dayText(item.spentOn, locale)}
                        {item.note ? ` · ${item.note}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.plus}>{formatMoney(item.amountMinor, locale)}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${
                        item.monthly
                          ? words('Arrêter', 'إيقاف', 'Stop')
                          : words('Supprimer', 'حذف', 'Delete')
                      }, ${say(locale, EXPENSE_LABELS[item.category])}`}
                      disabled={removing !== null}
                      onPress={() => void remove(item.id)}
                      hitSlop={12}
                      style={removing === item.id && { opacity: 0.4 }}
                    >
                      <Ionicons name="trash-outline" size={20} color={colors.muted} />
                    </Pressable>
                  </View>
                ))}
              </Card>
            ) : null}
          </Section>
          <Section title={words('Vos produits', 'منتجاتك', 'Your products')}>
            <Button
              variant="secondary"
              label={words('Mes prix d’achat', 'أسعار الشراء', 'My purchase prices')}
              onPress={() => router.push('/seller/costs')}
            />
            {accounts.products.length > 0 ? (
              <Card>
                {accounts.products.map((item) => {
                  const share =
                    item.profitMinor === null
                      ? null
                      : marginPercent(item.profitMinor, item.salesMinor);
                  return (
                    <View key={item.offerId} style={styles.line}>
                      <View style={styles.grow}>
                        <Text style={text.body} numberOfLines={2}>
                          {withVariant(localized(item.title, locale), item.variantLabel)}
                        </Text>
                        <Text style={text.muted}>
                          {words(
                            `${item.pieces} vendu(s) · ${formatMoney(item.salesMinor, locale)}`,
                            `${item.pieces} مباع · ${formatMoney(item.salesMinor, locale)}`,
                            `${item.pieces} sold · ${formatMoney(item.salesMinor, locale)}`,
                          )}
                        </Text>
                      </View>
                      <View style={styles.end}>
                        <Text
                          style={[
                            styles.plus,
                            item.profitMinor !== null && item.profitMinor < 0 && styles.loss,
                          ]}
                        >
                          {item.profitMinor === null ? '—' : formatMoney(item.profitMinor, locale)}
                        </Text>
                        <Text style={text.muted}>
                          {share === null
                            ? words('prix d’achat ?', 'سعر الشراء؟', 'purchase price?')
                            : `${share} %`}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </Card>
            ) : null}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

function Fact({
  label,
  value,
  note,
}: {
  readonly label: string;
  readonly value: string;
  readonly note?: string | undefined;
}) {
  return (
    <View style={styles.fact}>
      <Text style={text.muted}>{label}</Text>
      <Text style={styles.factValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {note ? <Text style={text.muted}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  end: { alignItems: 'flex-end' },
  hero: { gap: 4, padding: 16, borderRadius: radius + 4, backgroundColor: colors.navy },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { fontSize: 16, fontWeight: '700', color: '#fff', textTransform: 'capitalize' },
  heroLabel: { fontSize: 14, color: '#c7d0e6', textAlign: 'center' },
  heroValue: {
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  total: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  plus: { fontSize: 15, fontWeight: '700', color: colors.ink },
  minus: { fontSize: 15, fontWeight: '600', color: colors.muted },
  totalValue: { fontSize: 18, fontWeight: '800', color: colors.success },
  loss: { color: colors.danger },
  chart: { flexDirection: 'row' },
  column: { flex: 1, alignItems: 'center' },
  up: { width: '100%', height: BAR, justifyContent: 'flex-end', alignItems: 'center' },
  down: { width: '100%', alignItems: 'center' },
  base: { width: '100%', height: 1, backgroundColor: colors.border },
  bar: { width: 20 },
  barUp: { backgroundColor: colors.primary, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barDown: {
    backgroundColor: colors.danger,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
  barOff: { opacity: 0.45 },
  tick: { paddingTop: 6, fontSize: 12, color: colors.muted },
  tickOn: { fontWeight: '800', color: colors.ink },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fact: {
    flexGrow: 1,
    flexBasis: '45%',
    gap: 2,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
    backgroundColor: colors.card,
  },
  factValue: { fontSize: 18, lineHeight: 25, fontWeight: '800', color: colors.ink },
});
