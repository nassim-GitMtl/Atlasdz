import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BillLines } from '@/components/bill-lines';
import { Text } from '@/components/text';
import {
  Badge,
  Button,
  Card,
  Field,
  LoadState,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  Segmented,
  text,
} from '@/components/ui';
import { parseDinars } from '@/lib/collections';
import { formatDate, formatMoney, monthText } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import type { Locale, SellerBilling, Statement, StatementLine } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

const percent = (bps: number) => `${String(bps / 100).replace('.', ',')} %`;

function billState(bill: Statement, locale: Locale) {
  if (bill.status === 'PAID')
    return {
      tone: 'good' as const,
      label: `${say(locale, ['Payée le', 'دُفعت في', 'Paid on'])} ${bill.paidAt ? formatDate(bill.paidAt, locale) : ''}`,
    };
  if (bill.status === 'NOTHING_DUE')
    return {
      tone: 'neutral' as const,
      label: say(locale, ['Rien à payer', 'لا شيء للدفع', 'Nothing to pay']),
    };
  if (bill.status === 'OVERDUE')
    return { tone: 'bad' as const, label: say(locale, ['En retard', 'متأخر', 'Overdue']) };
  return {
    tone: 'wait' as const,
    label: `${say(locale, ['À payer avant le', 'يُدفع قبل', 'Due by'])} ${bill.dueAt ? formatDate(bill.dueAt, locale) : ''}`,
  };
}

/** Bills closed before the lines existed show their three amounts. */
function billLines(bill: Statement): readonly StatementLine[] {
  if (bill.lines && bill.lines.length > 0) return bill.lines;
  const amounts = [
    ['COMMISSION', bill.commissionMinor],
    ['PROMOTION', bill.promotionsMinor],
    ['PLAN', bill.planMinor],
  ] as const;
  return amounts
    .filter(([, amountMinor]) => amountMinor > 0)
    .map(([kind, amountMinor]) => ({
      kind,
      amountMinor,
      place: null,
      title: null,
      startsOn: null,
      endsOn: null,
      days: null,
      unitMinor: null,
    }));
}

/** « Abonnement et factures » (owner, 2026-12-24): the Seller Center's page, in the app. */
export default function BillingScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const billing = useRequest('seller-billing', () =>
    session.request<SellerBilling>('/api/v1/seller/billing'),
  );
  const b = billing.data;
  const reload = () => void billing.reload();
  const waiting = b?.promotions.filter((ad) => ad.status === 'REQUESTED').length ?? 0;
  return (
    <Screen refreshing={billing.loading && !!b} onRefresh={reload}>
      <ScreenHeader
        subtitle={say(locale, [
          'Votre formule, ce que vous devez ce mois et vos factures.',
          'باقتك، وما عليك هذا الشهر، وفواتيرك.',
          'Your plan, what you owe this month and your bills.',
        ])}
      />
      <LoadState
        loading={billing.loading && !b}
        error={b ? undefined : billing.error}
        onRetry={reload}
      />
      {b ? (
        <>
          {b.paused ? (
            <Notice tone="error">
              {say(locale, [
                'Vos offres sont en pause : une facture n’est pas payée. Elles reviennent dès que le paiement est enregistré.',
                'عروضك متوقفة: فاتورة غير مدفوعة. تعود بمجرد تسجيل الدفع.',
                'Your offers are paused: a bill is unpaid. They come back once the payment is recorded.',
              ])}
            </Notice>
          ) : null}
          <Plan billing={b} onDone={reload} />
          <Section
            title={`${say(locale, ['En cours ce mois', 'هذا الشهر', 'This month'])} · ${monthText(b.current.month, locale)}`}
          >
            <Card>
              <BillLines
                lines={b.current.lines ?? []}
                deliveredOrders={b.current.deliveredOrders}
                totalMinor={b.current.totalMinor}
                totalLabel={say(locale, [
                  'Estimation à ce jour',
                  'التقدير حتى اليوم',
                  'Estimate to date',
                ])}
              />
              <Text style={text.muted}>
                {say(locale, [
                  'Facture le 1er du mois suivant.',
                  'الفاتورة في أول الشهر التالي.',
                  'Billed on the 1st of next month.',
                ])}
              </Text>
              {waiting > 0 ? (
                <Button
                  label={say(locale, [
                    `Mises en avant à valider : ${waiting}`,
                    `إبرازات قيد المراجعة: ${waiting}`,
                    `Promotions waiting: ${waiting}`,
                  ])}
                  variant="secondary"
                  onPress={() => router.push('/seller/promote')}
                />
              ) : null}
            </Card>
            <Card>
              <Text style={text.heading}>
                {say(locale, ['Comment payer', 'طريقة الدفع', 'How to pay'])}
              </Text>
              <Text style={text.body} selectable>
                {b.settings.paymentDetails ||
                  say(locale, [
                    'Les instructions de paiement ne sont pas encore disponibles. Attendez des coordonnées vérifiées avant tout versement.',
                    'تعليمات الدفع غير متاحة بعد. انتظر بيانات دفع مؤكدة قبل تحويل أي مبلغ.',
                    'Payment instructions are not available yet. Wait for verified payment details before sending money.',
                  ])}
              </Text>
              <Text style={text.muted}>
                {say(locale, [
                  `Indiquez la référence de la facture. À payer dans les ${b.settings.graceDays} jours ; sans paiement, vos offres sont mises en pause.`,
                  `اذكر مرجع الفاتورة. تُدفع خلال ${b.settings.graceDays} يومًا؛ وإلا تتوقف عروضك.`,
                  `Quote the bill reference. Due within ${b.settings.graceDays} days; unpaid, your offers are paused.`,
                ])}
              </Text>
            </Card>
          </Section>
          <Section title={say(locale, ['Factures', 'الفواتير', 'Bills'])}>
            {b.statements.length === 0 ? (
              <Text style={text.muted}>
                {say(locale, [
                  'Aucune facture pour l’instant.',
                  'لا توجد فواتير بعد.',
                  'No bills yet.',
                ])}
              </Text>
            ) : (
              b.statements.map((bill) => <Bill key={bill.statementId ?? bill.month} bill={bill} />)
            )}
          </Section>
          <Credit billing={b} onDone={reload} />
          {b.plan === 'PRO' ? <ProBanner saved={b.proBanner} onDone={reload} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

function Plan({
  billing: b,
  onDone,
}: {
  readonly billing: SellerBilling;
  readonly onDone: () => void;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sub = b.subscription;
  const month = say(locale, ['mois', 'شهر', 'month']);

  async function choose(plan: 'FREE' | 'PRO') {
    setBusy(true);
    setFailed(false);
    try {
      await session.request('/api/v1/seller/billing/plan', { body: { plan } });
      onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const card = (pro: boolean, points: readonly string[]) => {
    const on = (b.plan === 'PRO') === pro;
    return (
      <View style={[styles.plan, on && styles.planOn]}>
        <View style={styles.row}>
          <Text style={[text.heading, styles.grow]}>
            {pro ? 'Pro' : say(locale, ['Gratuit', 'مجاني', 'Free'])}
          </Text>
          {on ? (
            <Badge label={say(locale, ['Votre formule', 'باقتك', 'Your plan'])} tone="good" />
          ) : null}
        </View>
        <Text style={styles.planPrice}>
          {formatMoney(pro ? b.settings.proPriceMinor : 0, locale)} / {month}
        </Text>
        {points.map((point) => (
          <View key={point} style={styles.row}>
            <Ionicons name="checkmark" size={18} color={colors.success} />
            <Text style={[text.body, styles.grow]}>{point}</Text>
          </View>
        ))}
      </View>
    );
  };
  const commission = say(locale, ['Commission', 'العمولة', 'Commission']);
  const ending = sub?.status === 'ACTIVE' && !!sub.endRequestedAt;
  return (
    <Section title={say(locale, ['Abonnement', 'الاشتراك', 'Plan'])}>
      {card(false, [
        `${say(locale, ['Jusqu’à', 'حتى', 'Up to'])} ${b.settings.freeOfferLimit} ${say(locale, ['offres en vente', 'عرضًا للبيع', 'offers on sale'])}${b.plan === 'FREE' ? ` (${b.offerCount} / ${b.offerLimit})` : ''}`,
        `${commission} : ${percent(b.settings.commissionBps)}`,
        say(locale, [
          'Toutes les fonctions de vente et de livraison',
          'كل وظائف البيع والتوصيل',
          'Every selling and delivery feature',
        ]),
      ])}
      {card(true, [
        say(locale, ['Offres illimitées', 'عروض غير محدودة', 'Unlimited offers']),
        `${commission} : ${percent(b.settings.proCommissionBps)}`,
        say(locale, [
          '1 mise en avant de 7 jours offerte chaque mois',
          'إبراز واحد لمدة 7 أيام مجانًا كل شهر',
          'One 7-day promotion free each month',
        ]),
      ])}
      {sub?.status === 'REJECTED' ? (
        <Notice tone="error">
          {say(locale, ['Demande Pro refusée', 'رُفض طلب Pro', 'Pro request refused'])}
          {sub.reason ? ` : ${sub.reason}` : ''}
        </Notice>
      ) : null}
      {sub?.status === 'REQUESTED' || ending ? (
        <Notice>
          {ending
            ? say(locale, [
                'Retour au Gratuit demandé, en attente de validation.',
                'طُلبت العودة إلى المجاني، بانتظار الموافقة.',
                'Back to Free requested, waiting for approval.',
              ])
            : say(locale, [
                'Demande Pro envoyée, en attente de validation par Atlas DZ.',
                'أُرسل طلب Pro، بانتظار موافقة Atlas DZ.',
                'Pro requested, waiting for Atlas DZ approval.',
              ])}
        </Notice>
      ) : null}
      {failed ? (
        <Notice tone="error">
          {say(locale, [
            'Non enregistré, réessayez dans un instant.',
            'لم يُحفظ، أعد المحاولة بعد قليل.',
            'Not saved, try again in a moment.',
          ])}
        </Notice>
      ) : null}
      {sub?.status === 'REQUESTED' ? (
        <Button
          label={say(locale, ['Annuler la demande', 'إلغاء الطلب', 'Cancel the request'])}
          variant="secondary"
          busy={busy}
          onPress={() => void choose('FREE')}
        />
      ) : ending ? (
        <Button
          label={say(locale, ['Garder Pro', 'الإبقاء على Pro', 'Keep Pro'])}
          variant="secondary"
          busy={busy}
          onPress={() => void choose('PRO')}
        />
      ) : b.plan === 'PRO' ? (
        <Button
          label={say(locale, [
            'Demander le retour au Gratuit',
            'طلب العودة إلى المجاني',
            'Ask to go back to Free',
          ])}
          variant="secondary"
          busy={busy}
          onPress={() => void choose('FREE')}
        />
      ) : (
        <>
          <Button
            label={say(locale, ['Demander Pro', 'طلب Pro', 'Ask for Pro'])}
            busy={busy}
            onPress={() => void choose('PRO')}
          />
          <Text style={text.muted}>
            {say(locale, [
              'Pro commence le jour où l’équipe Atlas valide votre demande ; vous payez les jours utilisés.',
              'يبدأ Pro يوم موافقة فريق أطلس على طلبك؛ وتدفع الأيام المستعملة.',
              'Pro starts the day the Atlas team approves your request; you pay the days used.',
            ])}
          </Text>
        </>
      )}
    </Section>
  );
}

/** One bill: month, amount and state; its lines on a tap. */
function Bill({ bill }: { readonly bill: Statement }) {
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const state = billState(bill, locale);
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.row}
      >
        <View style={styles.grow}>
          <Text style={text.heading}>{monthText(bill.month, locale)}</Text>
          {bill.reference ? <Text style={text.muted}>{bill.reference}</Text> : null}
          <Badge label={state.label} tone={state.tone} />
        </View>
        <Text style={text.price}>{formatMoney(bill.totalMinor, locale)}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>
      {open ? (
        <BillLines
          lines={billLines(bill)}
          deliveredOrders={bill.deliveredOrders}
          totalMinor={bill.totalMinor}
          totalLabel={say(locale, ['Total', 'المجموع', 'Total'])}
        />
      ) : null}
    </Card>
  );
}

type Method = SellerBilling['topups'][number]['method'];

/** Ad credit: the balance, a payment already made to declare, and what is being checked. */
function Credit({
  billing: b,
  onDone,
}: {
  readonly billing: SellerBilling;
  readonly onDone: () => void;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Method>('CCP');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'sent' | 'failed' | null>(null);
  const amountMinor = parseDinars(amount);
  const ready =
    amountMinor !== null &&
    amountMinor >= 100 &&
    amountMinor <= 100_000_000 &&
    reference.trim().length >= 3;

  async function declare() {
    setBusy(true);
    setResult(null);
    try {
      await session.request('/api/v1/seller/billing/topups', {
        body: { amountMinor, method, reference: reference.trim() },
      });
      setAmount('');
      setReference('');
      setOpen(false);
      setResult('sent');
      onDone();
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  }
  const pending = b.topups.filter((item) => item.status !== 'CONFIRMED');
  return (
    <Section title={say(locale, ['Crédit publicitaire', 'رصيد الإعلانات', 'Advertising credit'])}>
      <Card>
        <View style={styles.row}>
          <Text style={[text.body, styles.grow]}>
            {say(locale, ['Solde', 'الرصيد', 'Balance'])}
          </Text>
          <Text style={text.price}>{formatMoney(b.adCreditMinor, locale)}</Text>
        </View>
        <Text style={text.muted}>
          {say(locale, [
            'Il paie vos mises en avant à la fin du mois, pas la commission ni l’abonnement. Déclarez ici un versement déjà fait ; l’équipe le vérifie. Aucun paiement en ligne.',
            'يدفع إبرازاتك في نهاية الشهر، لا العمولة ولا الاشتراك. صرّح هنا بدفع أتممته ليتحقق منه الفريق. لا يوجد دفع إلكتروني.',
            'It pays for your promotions at the end of the month, not commission or your plan. Declare a payment already made; the team checks it. No online payment.',
          ])}
        </Text>
        {pending.map((item) => (
          <View key={item.id} style={styles.row}>
            <Text style={[text.body, styles.grow]}>
              {formatMoney(item.amountMinor, locale)} · {item.reference}
            </Text>
            <Badge
              label={
                item.status === 'REQUESTED'
                  ? say(locale, ['À vérifier', 'قيد التحقق', 'Being checked'])
                  : say(locale, ['Refusé', 'مرفوض', 'Refused'])
              }
              tone={item.status === 'REQUESTED' ? 'wait' : 'bad'}
            />
          </View>
        ))}
        {b.creditHistory.map((entry, index) => (
          <View key={`${entry.at}-${index}`} style={styles.row}>
            <View style={styles.grow}>
              <Text style={text.body}>
                {entry.kind === 'TOPUP'
                  ? say(locale, ['Versement confirmé', 'دفعة مؤكدة', 'Payment confirmed'])
                  : entry.kind === 'BILL'
                    ? say(locale, [
                        'Facture payée avec le crédit',
                        'فاتورة دُفعت بالرصيد',
                        'Bill paid with credit',
                      ])
                    : say(locale, ['Ajustement', 'تعديل', 'Adjustment'])}
              </Text>
              <Text style={text.muted}>
                {[formatDate(entry.at, locale), entry.note ?? entry.reference]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Text style={styles.movement}>
              {entry.amountMinor >= 0 ? '+' : '−'}
              {formatMoney(Math.abs(entry.amountMinor), locale)}
            </Text>
          </View>
        ))}
        {result === 'sent' ? (
          <Notice tone="success">
            {say(locale, [
              'Versement déclaré. Le crédit arrive après vérification.',
              'صُرّح بالدفع. يصل الرصيد بعد التحقق.',
              'Payment declared. The credit arrives once checked.',
            ])}
          </Notice>
        ) : null}
        {open ? (
          <>
            <Field
              label={say(locale, ['Montant versé (DA)', 'المبلغ المدفوع (دج)', 'Amount sent (DA)'])}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
            />
            <Segmented<Method>
              options={[
                ['CCP', 'CCP'],
                ['BARIDIMOB', 'BaridiMob'],
                ['TRANSFER', say(locale, ['Virement', 'تحويل', 'Transfer'])],
              ]}
              value={method}
              onChange={setMethod}
            />
            <Field
              label={say(locale, ['Référence du versement', 'مرجع الدفع', 'Payment reference'])}
              value={reference}
              onChangeText={setReference}
              maxLength={120}
            />
            {result === 'failed' ? (
              <Notice tone="error">
                {say(locale, [
                  'Non enregistré, réessayez dans un instant.',
                  'لم يُحفظ، أعد المحاولة بعد قليل.',
                  'Not saved, try again in a moment.',
                ])}
              </Notice>
            ) : null}
            <Button
              label={say(locale, ['Déclarer le versement', 'التصريح بالدفع', 'Declare payment'])}
              busy={busy}
              disabled={!ready}
              why={say(locale, [
                'Indiquez le montant et la référence (3 caractères au moins).',
                'أدخل المبلغ والمرجع (3 أحرف على الأقل).',
                'Enter the amount and the reference (3 characters at least).',
              ])}
              onPress={() => void declare()}
            />
          </>
        ) : (
          <Button
            label={say(locale, ['Déclarer un versement', 'التصريح بدفعة', 'Declare a payment'])}
            variant="secondary"
            onPress={() => {
              setOpen(true);
              setResult(null);
            }}
          />
        )}
      </Card>
    </Section>
  );
}

function ProBanner({
  saved,
  onDone,
}: {
  readonly saved: string | null;
  readonly onDone: () => void;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const [value, setValue] = useState(saved ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const body = value.trim();

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      await session.request('/api/v1/seller/billing/banner', { body: { text: body } });
      onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Section title="Pro">
      <Card>
        <Field
          label={say(locale, ['Bannière de votre boutique', 'لافتة متجرك', 'Your shop banner'])}
          hint={say(locale, [
            '3 à 160 caractères, vide pour la retirer',
            'من 3 إلى 160 حرفًا، فارغ للإزالة',
            '3 to 160 characters, empty to remove it',
          ])}
          value={value}
          onChangeText={setValue}
          multiline
          maxLength={160}
        />
        {failed ? (
          <Notice tone="error">
            {say(locale, [
              'Non enregistré, réessayez dans un instant.',
              'لم يُحفظ، أعد المحاولة بعد قليل.',
              'Not saved, try again in a moment.',
            ])}
          </Notice>
        ) : null}
        <Button
          label={say(locale, ['Enregistrer la bannière', 'حفظ اللافتة', 'Save the banner'])}
          busy={busy}
          saved={body === (saved ?? '')}
          disabled={body.length > 0 && body.length < 3}
          onPress={() => void save()}
        />
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, gap: 4 },
  plan: {
    gap: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius + 4,
    backgroundColor: colors.card,
  },
  planOn: { borderColor: colors.primary, borderWidth: 2 },
  planPrice: { fontSize: 18, fontWeight: '800', color: colors.ink },
  movement: { fontSize: 14, fontWeight: '700', color: colors.ink },
});
