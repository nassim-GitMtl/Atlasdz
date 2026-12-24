import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, View } from 'react-native';

import { pretty, usePlaces } from '@/components/commune-sheet';
import { OptionChips } from '@/components/option-chips';
import { PlacePicker } from '@/components/place-picker';
import { Stepper } from '@/components/stepper';
import { Text } from '@/components/text';
import { Button, Empty, Field, LoadState, Notice, Screen, text } from '@/components/ui';
import { api } from '@/lib/api';
import { splitName } from '@/lib/contact';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import {
  budgetLabel,
  categoryLabel,
  CLOTHES_SIZES,
  detailKind,
  detailLabel,
  EMPTY_DRAFT,
  firstOpenQuestion,
  IMPORT_BUDGETS,
  IMPORT_CATEGORIES,
  IMPORT_LIMITS,
  IMPORT_WHEN,
  importPhone,
  importRequestMessage,
  modeLabel,
  parseDraft,
  restoreDraft,
  SHOE_SIZES,
  stepProblem,
  storeDraft,
  whenLabel,
  type ImportBudget,
  type ImportCategory,
  type ImportDraft,
  type ImportPlace,
  type ImportProblem,
  type ImportQuestion,
  type ImportStep,
  type ImportWhen,
} from '@/lib/import-request';
import { useLibrary } from '@/lib/library';
import { readJson, removeJson, writeJson } from '@/lib/local-store';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import type { DeliveryDestination, Locale } from '@/lib/types';
import { useRequest } from '@/lib/use-request';

/** The answers stay 7 days on this phone, so signing in half-way loses nothing. */
const KEY = 'atlas.importDraft';
const SOURCES = 'AliExpress, Shein, Temu, Amazon, Instagram, TikTok…';
type Words = readonly [string, string, string];

const CATEGORY_ICON: Record<ImportCategory, keyof typeof Ionicons.glyphMap> = {
  shoes: 'footsteps-outline',
  clothes: 'shirt-outline',
  phones: 'phone-portrait-outline',
  beauty: 'color-palette-outline',
  home: 'home-outline',
  auto: 'car-outline',
  kids: 'happy-outline',
  other: 'ellipsis-horizontal',
};

const PROBLEMS: Record<ImportProblem, Words> = {
  product: [
    'Décrivez le produit en quelques mots (3 caractères au moins).',
    'صف المنتج في بضع كلمات (3 أحرف على الأقل).',
    'Describe the product in a few words (at least 3 characters).',
  ],
  link: [
    'Ce lien ne semble pas valide : collez l’adresse complète, ou laissez vide.',
    'يبدو أن هذا الرابط غير صالح: الصق العنوان كاملًا، أو اتركه فارغًا.',
    'This link does not look valid: paste the full address, or leave it empty.',
  ],
  category: ['Choisissez une catégorie.', 'اختر فئة.', 'Choose a category.'],
  quantity: [
    'Indiquez une quantité entre 1 et 999.',
    'أدخل كمية بين 1 و999.',
    'Enter a quantity between 1 and 999.',
  ],
  detail: [
    `${IMPORT_LIMITS.detail} caractères au plus.`,
    `${IMPORT_LIMITS.detail} حرفًا على الأكثر.`,
    `At most ${IMPORT_LIMITS.detail} characters.`,
  ],
  color: [
    `Couleur : ${IMPORT_LIMITS.color} caractères au plus.`,
    `اللون: ${IMPORT_LIMITS.color} حرفًا على الأكثر.`,
    `Colour: at most ${IMPORT_LIMITS.color} characters.`,
  ],
  budget: ['Choisissez un budget.', 'اختر ميزانية.', 'Choose a budget.'],
  when: ['Dites-nous pour quand.', 'أخبرنا متى تحتاجه.', 'Tell us when you need it.'],
  place: [
    'Choisissez la wilaya et la commune.',
    'اختر الولاية والبلدية.',
    'Choose the wilaya and the commune.',
  ],
  firstName: [
    'Indiquez votre prénom (2 lettres au moins).',
    'أدخل اسمك (حرفان على الأقل).',
    'Enter your first name (at least 2 letters).',
  ],
  lastName: [
    'Indiquez votre nom (2 lettres au moins).',
    'أدخل لقبك (حرفان على الأقل).',
    'Enter your last name (at least 2 letters).',
  ],
  phone: [
    'Indiquez un mobile algérien : 05, 06 ou 07 puis 8 chiffres.',
    'أدخل رقم جوال جزائري: 05 أو 06 أو 07 ثم 8 أرقام.',
    'Enter an Algerian mobile: 05, 06 or 07 then 8 digits.',
  ],
};

const asPlace = (place: DeliveryDestination, locale: Locale): ImportPlace => ({
  id: place.id,
  commune: pretty(localized(place.name, locale)).slice(0, 80),
  wilaya: place.wilaya ? pretty(localized(place.wilaya.name, locale)).slice(0, 80) : '',
  code: (place.wilaya?.code ?? '').slice(0, 3),
});

/**
 * « Demande d'importation » (owner, 2026-12-23, canvas MyLWzqzJw6Xp7tYZ67z2hH), as on the site:
 * five short questions, a summary, then one clear message to the import shop. `q` is what was
 * searched. No account needed (owner, 2026-12-23): it is sent as a guest, as a checkout is, then
 * the client is invited to finish the account, with the same mobile.
 */
export default function ImportRequestScreen() {
  const { locale } = useI18n();
  const l = (...words: Words) => say(locale, words);
  const params = useLocalSearchParams<{ q?: string }>();
  const asked = (typeof params.q === 'string' ? params.q : '')
    .trim()
    .slice(0, IMPORT_LIMITS.product);
  const session = useSession();
  const library = useLibrary();
  const shop = useRequest('import-shop', () =>
    api<{ shop: { slug: string; name: string } | null }>('/api/v1/catalog/import-shop'),
  );
  const { destinations, items: communesAll, wilayas } = usePlaces();

  // Only what was answered; the last delivery's commune, name and phone fill in the rest.
  const [answers, setAnswers] = useState<Partial<ImportDraft>>({});
  const [step, setStep] = useState<ImportStep>(1);
  const [ready, setReady] = useState(false);
  const [fromSummary, setFromSummary] = useState(false);
  const [problem, setProblem] = useState<ImportProblem | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [thread, setThread] = useState<string | null>(null);
  const [otherSize, setOtherSize] = useState(false);
  const [linkAsked, setLinkAsked] = useState(false);
  const [changing, setChanging] = useState(false);
  const [wilaya, setWilaya] = useState<string | null>(null);

  const known = useMemo((): Partial<ImportDraft> => {
    const last = library.addresses[0]?.contact;
    const { first, last: family } = splitName(last?.recipientName ?? '');
    const home = communesAll.find((d) => d.id === library.delivery?.destinationId);
    return {
      firstName: first,
      lastName: family,
      phone: importPhone(last?.phone ?? '') ?? '',
      place: home ? asPlace(home, locale) : null,
    };
  }, [library.addresses, library.delivery, communesAll, locale]);
  const draft = useMemo(
    (): ImportDraft => ({ ...EMPTY_DRAFT, ...known, ...answers }),
    [known, answers],
  );

  // Back from signing in, or a request left half-way: the same answers, at the same step. A new
  // search starts a new request.
  useEffect(() => {
    void readJson<string | null>(KEY, null).then((raw) => {
      const saved = restoreDraft(raw, Date.now());
      if (saved && (!asked || asked === saved.draft.product.trim())) {
        const { place, firstName, lastName, phone, ...rest } = saved.draft;
        const open = firstOpenQuestion(saved.draft);
        setAnswers({
          ...rest,
          ...(place ? { place } : {}),
          ...(firstName ? { firstName } : {}),
          ...(lastName ? { lastName } : {}),
          ...(phone ? { phone } : {}),
        });
        setStep(open !== null && open < saved.step ? open : saved.step);
      } else if (asked) setAnswers({ product: asked });
      setReady(true);
    });
  }, [asked]);
  useEffect(() => {
    if (ready && thread === null) void writeJson(KEY, storeDraft(draft, step, Date.now()));
  }, [ready, draft, step, thread]);

  const update = (patch: Partial<ImportDraft>) => {
    setAnswers((now) => ({ ...now, ...patch }));
    setProblem(null);
    setFailed(false);
  };
  const go = useCallback(
    (next: ImportStep) => {
      setProblem(null);
      setFailed(false);
      setStep(next);
      AccessibilityInfo.announceForAccessibility(
        next === 6
          ? say(locale, ['Récapitulatif', 'الملخص', 'Summary'])
          : say(locale, [`Étape ${next} sur 5`, `الخطوة ${next} من 5`, `Step ${next} of 5`]),
      );
    },
    [locale],
  );
  // Android's back button goes to the question before, then leaves.
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step === 1 || thread !== null) return false;
        go((step - 1) as ImportStep);
        return true;
      });
      return () => back.remove();
    }, [step, thread, go]),
  );

  const forward = () => {
    if (step === 6) return;
    const open = stepProblem(draft, step);
    if (open) return setProblem(open);
    // Changed from the summary: straight back to it (the details follow a new category).
    const back = fromSummary && step !== 2 && firstOpenQuestion(draft) === null;
    if (back || step === 5) setFromSummary(false);
    go(back ? 6 : ((step + 1) as ImportStep));
  };
  const chooseCategory = (category: ImportCategory) => {
    setOtherSize(false);
    update({
      category,
      ...(detailKind(category) !== detailKind(draft.category) ? { detail: '' } : {}),
    });
  };
  const target = shop.data?.shop;
  const customer = session.status === 'signedIn' && session.actor === 'customer';
  const seller = session.status === 'signedIn' && !customer;
  const send = async () => {
    const complete = parseDraft(draft);
    if (!complete || !target) {
      const open = firstOpenQuestion(draft);
      if (open === null) return setFailed(true);
      go(open);
      return setProblem(stepProblem(draft, open));
    }
    setBusy(true);
    setFailed(false);
    try {
      const path = `/api/v1/shop-chat/shops/${encodeURIComponent(target.slug)}`;
      const message = {
        method: 'POST' as const,
        body: { body: importRequestMessage(complete, locale) },
      };
      const sent = customer
        ? await session.request<{ id: string }>(path, message)
        : await api<{ id: string }>(path, {
            ...message,
            token: await session.signInGuest(null, locale),
          });
      setThread(sent.id);
      void removeJson(KEY);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (!ready || !target)
    return (
      <Screen>
        <LoadState
          loading={!ready || (shop.loading && !shop.data)}
          error={shop.data ? undefined : shop.error}
          onRetry={() => void shop.reload()}
        />
        {ready && shop.data ? (
          <Empty
            icon="airplane-outline"
            text={l(
              'Les demandes d’importation ne sont pas ouvertes pour le moment.',
              'طلبات الاستيراد غير متاحة حاليًا.',
              'Import requests are not open right now.',
            )}
          />
        ) : null}
      </Screen>
    );

  if (thread !== null)
    return (
      <Sent
        shopName={target.name}
        thread={thread}
        phone={importPhone(draft.phone) ?? ''}
        guest={session.account?.guest === true}
      />
    );

  const kind = detailKind(draft.category);
  const sizes = kind === 'shoeSize' ? SHOE_SIZES : kind === 'clothesSize' ? CLOTHES_SIZES : null;
  const customSize =
    sizes !== null && (otherSize || (draft.detail !== '' && !sizes.includes(draft.detail)));
  const communes = communesAll
    .filter((d) => d.wilaya?.id === wilaya)
    .map((d) => ({ id: d.id, label: pretty(localized(d.name, locale)) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));

  // A shop's session cannot ask as a client; everyone else sends straight away.
  const accountCard = seller ? (
    <View style={styles.card}>
      <Text style={text.muted}>
        {l(
          'Passez à votre espace client pour envoyer la demande. Vos réponses sont gardées.',
          'انتقل إلى حساب الزبون لإرسال الطلب. إجاباتك محفوظة.',
          'Switch to your customer space to send it. Your answers are kept.',
        )}
      </Text>
      <Button
        label={l('Changer d’espace', 'تغيير المساحة', 'Switch space')}
        onPress={() => router.push('/space')}
      />
    </View>
  ) : customer ? null : (
    <View style={styles.row}>
      <Text style={[text.muted, styles.flex]}>
        {l(
          'Pas besoin de compte pour envoyer. Déjà client ?',
          'لا تحتاج إلى حساب للإرسال. لديك حساب؟',
          'No account needed to send. Already a client?',
        )}
      </Text>
      <TextLink
        label={l('Se connecter', 'تسجيل الدخول', 'Sign in')}
        onPress={() => router.push('/login')}
      />
    </View>
  );

  const summary: readonly (readonly [label: string, value: string, target: ImportQuestion])[] = [
    [l('Produit', 'المنتج', 'Product'), draft.product.trim(), 1],
    ...(draft.link.trim() ? [[l('Lien', 'الرابط', 'Link'), draft.link.trim(), 1] as const] : []),
    [
      l('Détails', 'التفاصيل', 'Details'),
      [
        draft.category ? categoryLabel(draft.category, locale) : '',
        draft.detail.trim(),
        draft.color.trim(),
        `×${draft.quantity}`,
      ]
        .filter(Boolean)
        .join(' · '),
      2,
    ],
    [l('Budget', 'الميزانية', 'Budget'), draft.budget ? budgetLabel(draft.budget, locale) : '', 4],
    [l('Pour quand', 'متى', 'When'), draft.when ? whenLabel(draft.when, locale) : '', 4],
    [
      l('Livraison', 'التوصيل', 'Delivery'),
      [
        draft.mode === 'office' ? l('Bureau', 'المكتب', 'Office') : l('Domicile', 'المنزل', 'Home'),
        draft.place?.commune ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
      5,
    ],
    [l('Nom', 'الاسم', 'Name'), `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim(), 5],
    [l('Téléphone', 'الهاتف', 'Phone'), importPhone(draft.phone) ?? draft.phone.trim(), 5],
  ];

  return (
    // A new page per question: each starts at its top.
    <Screen key={step}>
      <View style={styles.progress}>
        <View style={styles.progressHead}>
          {step > 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={l('Étape précédente', 'الخطوة السابقة', 'Previous step')}
              onPress={() => go((step - 1) as ImportStep)}
              style={styles.back}
            >
              <Ionicons
                name={locale === 'ar' ? 'arrow-forward' : 'arrow-back'}
                size={22}
                color={colors.ink}
              />
            </Pressable>
          ) : null}
          <Text style={styles.stepText}>
            {step === 6
              ? l('Récapitulatif', 'الملخص', 'Summary')
              : l(`Étape ${step} sur 5`, `الخطوة ${step} من 5`, `Step ${step} of 5`)}
          </Text>
        </View>
        <View style={styles.track} aria-hidden>
          <View style={[styles.trackOn, { width: `${Math.min(step, 5) * 20}%` }]} />
        </View>
      </View>

      {step === 1 ? (
        <>
          <Question>
            {l('Qu’est-ce que vous cherchez ?', 'ما الذي تبحث عنه؟', 'What are you looking for?')}
          </Question>
          <Text style={text.muted}>
            {l(
              'Quelques mots suffisent. Un lien aide à trouver le bon modèle.',
              'بضع كلمات تكفي. الرابط يساعد على إيجاد الطراز المناسب.',
              'A few words are enough. A link helps find the right model.',
            )}
          </Text>
          <Field
            label={l('En quelques mots', 'في بضع كلمات', 'In a few words')}
            value={draft.product}
            onChangeText={(product) => update({ product })}
            multiline
            maxLength={IMPORT_LIMITS.product}
            error={problem === 'product'}
            placeholder={l(
              'Ex. : baskets Nike Air, noir',
              'مثال: حذاء Nike Air، أسود',
              'E.g. Nike Air sneakers, black',
            )}
          />
          {linkAsked || draft.link !== '' ? (
            <Field
              label={l(
                'Lien du produit (facultatif)',
                'رابط المنتج (اختياري)',
                'Product link (optional)',
              )}
              hint={SOURCES}
              value={draft.link}
              onChangeText={(link) => update({ link })}
              autoFocus={linkAsked && draft.link === ''}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={IMPORT_LIMITS.link}
              error={problem === 'link'}
              placeholder="https://…"
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setLinkAsked(true)}
              style={[styles.card, styles.linkRow]}
            >
              <Ionicons name="link" size={24} color={colors.primary} />
              <View style={styles.flex}>
                <Text style={styles.strong}>
                  {l('Coller un lien', 'الصق رابطًا', 'Paste a link')}
                </Text>
                <Text style={text.muted}>{SOURCES}</Text>
              </View>
            </Pressable>
          )}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Question>{l('C’est quoi ?', 'ما هو؟', 'What is it?')}</Question>
          <View style={styles.cats} accessibilityRole="radiogroup">
            {IMPORT_CATEGORIES.map((category) => {
              const on = draft.category === category;
              return (
                <Pressable
                  key={category}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => chooseCategory(category)}
                  style={[styles.cat, on && styles.catOn]}
                >
                  <Ionicons
                    name={CATEGORY_ICON[category]}
                    size={26}
                    color={on ? colors.primaryDark : colors.ink}
                  />
                  <Text style={[styles.catText, on && { color: colors.primaryDark }]}>
                    {categoryLabel(category, locale)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Question>{l('Les détails', 'التفاصيل', 'The details')}</Question>
          {sizes ? (
            <View>
              <Text style={styles.label}>{detailLabel(kind, locale)}</Text>
              <OptionChips
                variants={[
                  ...sizes.map((size) => ({ id: size, label: size })),
                  { id: 'other', label: l('Autre', 'أخرى', 'Other') },
                ]}
                selected={customSize ? 'other' : draft.detail || null}
                onSelect={(size) => {
                  setOtherSize(size === 'other');
                  update({ detail: size === 'other' ? '' : size });
                }}
              />
            </View>
          ) : null}
          {sizes === null || customSize ? (
            <Field
              label={
                sizes !== null || kind === 'model'
                  ? detailLabel(kind, locale)
                  : `${detailLabel(kind, locale)} ${l('(facultatif)', '(اختياري)', '(optional)')}`
              }
              value={draft.detail}
              onChangeText={(detail) => update({ detail })}
              maxLength={IMPORT_LIMITS.detail}
              error={problem === 'detail'}
              placeholder={
                kind === 'shoeSize'
                  ? l('Ex. : 47', 'مثال: 47', 'E.g. 47')
                  : kind === 'clothesSize'
                    ? l('Ex. : 3XL', 'مثال: 3XL', 'E.g. 3XL')
                    : kind === 'model'
                      ? l(
                          'Ex. : iPhone 13, 128 Go',
                          'مثال: iPhone 13، 128 جيغا',
                          'E.g. iPhone 13, 128 GB',
                        )
                      : l(
                          'Ex. : taille, matière, modèle…',
                          'مثال: المقاس، المادة، الطراز…',
                          'E.g. size, material, model…',
                        )
              }
            />
          ) : null}
          <Field
            label={l('Couleur (facultatif)', 'اللون (اختياري)', 'Colour (optional)')}
            value={draft.color}
            onChangeText={(color) => update({ color })}
            maxLength={IMPORT_LIMITS.color}
            error={problem === 'color'}
            placeholder={l('Ex. : noir et rouge', 'مثال: أسود وأحمر', 'E.g. black and red')}
          />
          <View style={styles.quantity}>
            <Text style={styles.label}>{l('Quantité', 'الكمية', 'Quantity')}</Text>
            <Stepper
              value={draft.quantity}
              min={1}
              max={999}
              decreaseLabel={l('Un de moins', 'واحد أقل', 'One less')}
              increaseLabel={l('Un de plus', 'واحد أكثر', 'One more')}
              onChange={(quantity) => update({ quantity })}
            />
          </View>
        </>
      ) : null}

      {step === 4 ? (
        <>
          <Question>{l('Votre budget ?', 'ميزانيتك؟', 'Your budget?')}</Question>
          <OptionChips
            variants={IMPORT_BUDGETS.map((id) => ({ id, label: budgetLabel(id, locale) }))}
            selected={draft.budget}
            onSelect={(budget) => update({ budget: budget as ImportBudget })}
          />
          <Question>{l('Pour quand ?', 'متى تحتاجه؟', 'When do you need it?')}</Question>
          <OptionChips
            variants={IMPORT_WHEN.map((id) => ({ id, label: whenLabel(id, locale) }))}
            selected={draft.when}
            onSelect={(when) => update({ when: when as ImportWhen })}
          />
          <Text style={text.muted}>
            {l(
              `C’est un souhait. ${target.name} vous donne le vrai délai avec le prix.`,
              `هذه رغبة. يعطيك ${target.name} المدة الحقيقية مع السعر.`,
              `It’s a wish. ${target.name} gives you the real delay with the price.`,
            )}
          </Text>
        </>
      ) : null}

      {step === 5 ? (
        <>
          <Question>{l('Où livrer ?', 'أين نوصل؟', 'Where to deliver?')}</Question>
          <View style={styles.card}>
            {draft.place && !changing ? (
              <View style={styles.place}>
                <Ionicons name="location" size={20} color={colors.primary} />
                <Text style={[styles.strong, styles.flex]}>
                  {draft.place.code ? `${draft.place.code} · ` : ''}
                  {draft.place.wilaya}, {draft.place.commune}
                </Text>
                <TextLink
                  label={l('Changer', 'تغيير', 'Change')}
                  onPress={() => {
                    const now = communesAll.find((d) => d.id === draft.place?.id);
                    setWilaya(now?.wilaya?.id ?? null);
                    setChanging(true);
                  }}
                />
              </View>
            ) : destinations.data ? (
              <>
                <PlacePicker
                  label={l('Wilaya', 'الولاية', 'Wilaya')}
                  value={wilayas.find((w) => w.id === wilaya) ?? null}
                  places={wilayas}
                  onChange={(next) => setWilaya(next.id)}
                />
                <PlacePicker
                  label={l('Commune', 'البلدية', 'Commune')}
                  value={communes.find((c) => c.id === draft.place?.id) ?? null}
                  places={communes}
                  disabled={wilaya === null}
                  onChange={(next) => {
                    const chosen = communesAll.find((d) => d.id === next.id);
                    if (!chosen) return;
                    update({ place: asPlace(chosen, locale) });
                    setChanging(false);
                  }}
                />
              </>
            ) : (
              <LoadState
                loading={destinations.loading}
                error={destinations.error}
                onRetry={() => void destinations.reload()}
              />
            )}
            <OptionChips
              variants={(['office', 'home'] as const).map((id) => ({
                id,
                label: modeLabel(id, locale),
              }))}
              selected={draft.mode}
              onSelect={(mode) => update({ mode: mode === 'home' ? 'home' : 'office' })}
            />
          </View>
          <View style={styles.card}>
            <Text style={text.heading}>{l('Vos coordonnées', 'معلوماتك', 'Your details')}</Text>
            <Field
              label={l('Prénom', 'الاسم', 'First name')}
              value={draft.firstName}
              onChangeText={(firstName) => update({ firstName })}
              autoComplete="given-name"
              maxLength={IMPORT_LIMITS.name}
              error={problem === 'firstName'}
            />
            <Field
              label={l('Nom', 'اللقب', 'Last name')}
              value={draft.lastName}
              onChangeText={(lastName) => update({ lastName })}
              autoComplete="family-name"
              maxLength={IMPORT_LIMITS.name}
              error={problem === 'lastName'}
            />
            <Field
              label={l('Téléphone', 'الهاتف', 'Phone')}
              hint={l(
                'Mobile algérien : 05, 06 ou 07 puis 8 chiffres.',
                'جوال جزائري: 05 أو 06 أو 07 ثم 8 أرقام.',
                'Algerian mobile: 05, 06 or 07 then 8 digits.',
              )}
              value={draft.phone}
              onChangeText={(phone) => update({ phone })}
              autoComplete="tel"
              keyboardType="phone-pad"
              maxLength={IMPORT_LIMITS.phone}
              error={problem === 'phone'}
              placeholder="0555000000"
            />
          </View>
        </>
      ) : null}

      {step === 6 ? (
        <>
          <Question>{l('Tout est bon ?', 'هل كل شيء صحيح؟', 'All good?')}</Question>
          <View style={styles.card}>
            {summary.map(([label, value, where]) => (
              <View key={label} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={text.muted}>{label}</Text>
                  <Text style={styles.strong} numberOfLines={4}>
                    {value}
                  </Text>
                </View>
                <TextLink
                  label={l('Modifier', 'تعديل', 'Edit')}
                  about={label}
                  onPress={() => {
                    setFromSummary(true);
                    go(where);
                  }}
                />
              </View>
            ))}
          </View>
          <Text style={text.muted}>
            {l(
              'Gratuit et sans engagement : rien n’est commandé tant que vous n’avez pas accepté le prix.',
              'مجاني ودون التزام: لا يُطلب شيء حتى تقبل السعر.',
              'Free, no commitment: nothing is ordered until you accept the price.',
            )}
          </Text>
          {accountCard}
        </>
      ) : null}

      {problem ? <Notice tone="error">{say(locale, PROBLEMS[problem])}</Notice> : null}
      {failed ? (
        <Notice tone="error">
          {l(
            'Envoi impossible pour le moment. Réessayez dans un instant.',
            'تعذّر الإرسال حاليًا. أعد المحاولة بعد قليل.',
            'Could not send right now. Try again in a moment.',
          )}
        </Notice>
      ) : null}
      {step < 6 ? (
        <Button
          variant="strong"
          label={
            step === 5
              ? l('Voir le récapitulatif', 'عرض الملخص', 'See the summary')
              : l('Continuer', 'متابعة', 'Continue')
          }
          onPress={forward}
        />
      ) : seller ? null : (
        <Button
          variant="strong"
          label={l('Envoyer ma demande', 'إرسال طلبي', 'Send my request')}
          busy={busy}
          onPress={() => void send()}
        />
      )}
    </Screen>
  );
}

function Question({ children }: { readonly children: ReactNode }) {
  return (
    <Text style={text.title} accessibilityRole="header">
      {children}
    </Text>
  );
}

function TextLink({
  label,
  about,
  onPress,
}: {
  readonly label: string;
  readonly about?: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={about ? `${label} : ${about}` : label}
      onPress={onPress}
      style={styles.link}
    >
      <Text style={text.link}>{label}</Text>
    </Pressable>
  );
}

/** « Demande envoyée »: what happens next, and the conversation where the price comes. */
function Sent({
  shopName,
  thread,
  phone,
  guest,
}: {
  readonly shopName: string;
  readonly thread: string;
  readonly phone: string;
  /** Sent without an account: invited to finish it, with the mobile of the request. */
  readonly guest: boolean;
}) {
  const { locale } = useI18n();
  const l = (...words: Words) => say(locale, words);
  const next: readonly (readonly [string, string])[] = [
    [
      l(
        `${shopName} vous envoie un prix`,
        `يرسل لك ${shopName} سعرًا`,
        `${shopName} sends you a price`,
      ),
      l(
        'Prix, livraison, acompte et délai',
        'السعر والتوصيل والعربون والمدة',
        'Price, delivery, deposit and delay',
      ),
    ],
    [
      l('Vous acceptez, ou non', 'تقبل، أو لا', 'You accept, or not'),
      l('Sans engagement', 'دون التزام', 'No commitment'),
    ],
    [
      l('Vous versez l’acompte', 'تدفع العربون', 'You pay the deposit'),
      l(
        `${shopName} vous explique comment`,
        `يشرح لك ${shopName} الطريقة`,
        `${shopName} tells you how`,
      ),
    ],
    [
      l('Livraison', 'التوصيل', 'Delivery'),
      l(
        'Le reste se paie à la livraison',
        'يُدفع الباقي عند الاستلام',
        'The rest is paid on delivery',
      ),
    ],
  ];
  return (
    <Screen>
      <View style={styles.sent}>
        <Ionicons name="checkmark-circle" size={64} color={colors.success} />
        <Text style={text.title} accessibilityRole="header">
          {l('Demande envoyée', 'تم إرسال الطلب', 'Request sent')}
        </Text>
        <Text style={[text.body, { textAlign: 'center' }]}>
          {l(
            `${shopName} l’étudie et vous répond dans vos Messages.`,
            `يدرسه ${shopName} ويرد عليك في رسائلك.`,
            `${shopName} looks into it and answers in your Messages.`,
          )}
        </Text>
      </View>
      <View style={styles.card}>
        {next.map(([title, body], at) => (
          <View key={title} style={styles.next}>
            <View style={styles.number}>
              <Text style={styles.numberText}>{at + 1}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.strong}>{title}</Text>
              <Text style={text.muted}>{body}</Text>
            </View>
          </View>
        ))}
      </View>
      {guest ? (
        <View style={styles.card}>
          <Text style={text.heading}>
            {l(
              'Créez votre compte pour ne rien manquer',
              'أنشئ حسابك حتى لا يفوتك شيء',
              'Create your account and miss nothing',
            )}
          </Text>
          <Text style={text.muted}>
            {l(
              `Pour l’instant, la réponse n’arrive que sur ce téléphone. Avec un compte au ${phone}, vous suivez le prix et la livraison depuis n’importe quel appareil, et vous commandez plus vite.`,
              `حاليًا يصل الرد إلى هذا الهاتف فقط. بحساب على الرقم ${phone} تتابع السعر والتوصيل من أي جهاز، وتطلب أسرع.`,
              `For now, the answer only comes to this phone. With an account on ${phone}, you follow the price and the delivery from any device, and order faster.`,
            )}
          </Text>
          <Button
            variant="strong"
            label={l('Créer mon compte', 'إنشاء حسابي', 'Create my account')}
            onPress={() => router.push(`/finish-account?phone=${phone}`)}
          />
        </View>
      ) : null}
      <Button
        variant={guest ? 'secondary' : 'strong'}
        label={l('Suivre ma demande', 'تتبع طلبي', 'Follow my request')}
        onPress={() => router.replace(`/messages/chat?thread=${thread}`)}
      />
      <Button
        variant="secondary"
        label={l('Continuer mes achats', 'متابعة التسوق', 'Keep shopping')}
        onPress={() => router.navigate('/')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.ink },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink },
  progress: { gap: 8 },
  progressHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { width: 44, height: 44, marginStart: -10, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 14, fontWeight: '700', color: colors.muted },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  trackOn: { height: 6, borderRadius: 3, backgroundColor: colors.amber },
  card: { gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.card },
  linkRow: { flexDirection: 'row', alignItems: 'center' },
  cats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cat: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 84,
    gap: 6,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.card,
    backgroundColor: colors.card,
  },
  catOn: { borderColor: colors.primary, backgroundColor: colors.soft },
  catText: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  quantity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: 44, justifyContent: 'center' },
  sent: { alignItems: 'center', gap: 8, paddingTop: 12 },
  next: { flexDirection: 'row', gap: 12 },
  number: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffe7b3',
  },
  numberText: { fontSize: 14, fontWeight: '800', color: colors.amberInk },
});
