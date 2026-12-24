'use client';
import {
  ArrowLeft,
  Car,
  Check,
  DeviceMobile,
  DotsThree,
  House,
  Info,
  Link as LinkIcon,
  MapPin,
  Minus,
  Palette,
  Plus,
  ShieldCheck,
  Smiley,
  Sneaker,
  TShirt,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { savedCommune } from '@/lib/commune-cookie';
import { contentLocale, lang, localizedHref, type Locale } from '@/lib/i18n';
import {
  CLOTHES_SIZES,
  IMPORT_BUDGETS,
  IMPORT_CATEGORIES,
  IMPORT_LIMITS,
  IMPORT_WHEN,
  SHOE_SIZES,
  budgetLabel,
  categoryLabel,
  detailKind,
  detailLabel,
  draftWithQuery,
  firstOpenQuestion,
  importPhone,
  modeLabel,
  restoreDraft,
  stepProblem,
  storeDraft,
  whenLabel,
  type ImportCategory,
  type ImportContact,
  type ImportDraft,
  type ImportPlace,
  type ImportProblem,
  type ImportQuestion,
  type ImportStep,
} from '@/lib/import-request';
import { keepAccountPhone } from '@/lib/account-phone-hint';
import { pretty } from '@/lib/place-name';
import { sendImportRequest } from './actions';

/** `guest`: ordered or asked without an account; it can write, and finish it on « Mon compte ». */
export type ImportAccount = 'signedOut' | 'guest' | 'ready';

type Place = {
  id: string;
  name: { fr: string; ar: string };
  wilaya: { id: string; code: string; name: { fr: string; ar: string } } | null;
};

/** The answers stay 7 days in this browser, so signing in half-way loses nothing. */
const KEY = 'atlas.import-draft';
const store = {
  read: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  write: (value: string) => {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Private browsing: the answers stay for this visit only.
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing was kept.
    }
  },
};

const CATEGORY_ICON: Record<ImportCategory, typeof Sneaker> = {
  shoes: Sneaker,
  clothes: TShirt,
  phones: DeviceMobile,
  beauty: Palette,
  home: House,
  auto: Car,
  kids: Smiley,
  other: DotsThree,
};

const asPlace = (place: Place, locale: Locale): ImportPlace => ({
  id: place.id,
  commune: pretty(place.name[contentLocale(locale)]).slice(0, 80),
  wilaya: pretty(place.wilaya?.name[contentLocale(locale)] ?? '').slice(0, 80),
  code: (place.wilaya?.code ?? '').slice(0, 3),
});

const chip = (on: boolean) => `iq__chip${on ? ' is-on' : ''}`;

/**
 * « Demande d'importation » (owner, 2026-12-23, canvas MyLWzqzJw6Xp7tYZ67z2hH): what, which
 * kind, the details, budget and timing, where to deliver; then a summary and « Envoyer ».
 */
export function ImportQuestionnaire({
  locale,
  shopName,
  account,
  query,
  contact,
}: {
  readonly locale: Locale;
  readonly shopName: string;
  readonly account: ImportAccount;
  readonly query?: string | undefined;
  /** The client's last delivery name and phone, offered again. */
  readonly contact?: ImportContact | null;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [draft, setDraft] = useState<ImportDraft>(() => draftWithQuery(query));
  const [step, setStep] = useState<ImportStep>(1);
  const [ready, setReady] = useState(false);
  const [fromSummary, setFromSummary] = useState(false);
  const [problem, setProblem] = useState<ImportProblem | null>(null);
  const [failure, setFailure] = useState<'invalid' | 'failed' | 'auth' | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  /** Sent without an account: the mobile to finish it with. */
  const [invite, setInvite] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [linkAsked, setLinkAsked] = useState(false);
  const [otherSize, setOtherSize] = useState(false);
  const [places, setPlaces] = useState<Place[] | 'loading' | 'error' | null>(null);
  const [changing, setChanging] = useState(false);
  const [wilaya, setWilaya] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const focusLink = useRef(false);

  // Back from signing in, or a request left half-way: the same answers, at the same step. A new
  // search starts a new request.
  useEffect(() => {
    const saved = restoreDraft(store.read(), Date.now());
    const asked = (query ?? '').trim();
    // Name and phone start from the last delivery when not answered yet.
    const known = (d: ImportDraft): ImportDraft =>
      contact
        ? {
            ...d,
            firstName: d.firstName || contact.firstName,
            lastName: d.lastName || contact.lastName,
            phone: d.phone || contact.phone,
          }
        : d;
    if (saved && (!asked || asked === saved.draft.product.trim())) {
      const restored = known(saved.draft);
      const open = firstOpenQuestion(restored);
      setDraft(restored);
      setStep(open !== null && open < saved.step ? open : saved.step);
    } else {
      setDraft(known(draftWithQuery(query)));
      if (asked) setStep(1);
    }
    setReady(true);
  }, [query, contact]);

  useEffect(() => {
    if (ready && sentTo === null) store.write(storeDraft(draft, step, Date.now()));
  }, [ready, draft, step, sentTo]);

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step, sentTo]);

  // « Où livrer ? » starts from the commune chosen on the site, when there is one.
  useEffect(() => {
    if (step !== 5 || places !== null) return;
    setPlaces('loading');
    fetch('/delivery-destinations?all=1')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('places'))))
      .then((data: { items: Place[] }) => {
        const real = data.items.filter((p) => p.wilaya);
        setPlaces(real);
        const home = savedCommune();
        const match = home ? real.find((p) => p.id === home.id) : undefined;
        if (match) setDraft((d) => (d.place ? d : { ...d, place: asPlace(match, locale) }));
      })
      .catch(() => setPlaces('error'));
  }, [step, places, locale]);

  const update = (patch: Partial<ImportDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblem(null);
    setFailure(null);
  };
  const go = (next: ImportStep) => {
    moved.current = true;
    setProblem(null);
    setFailure(null);
    setStep(next);
  };
  const forward = () => {
    if (step === 6) return;
    const open = stepProblem(draft, step);
    if (open) {
      setProblem(open);
      return;
    }
    // Changed from the summary: straight back to it (the details follow a new category).
    const back = fromSummary && step !== 2 && firstOpenQuestion(draft) === null;
    if (back || step === 5) setFromSummary(false);
    go(back ? 6 : ((step + 1) as ImportStep));
  };
  const edit = (target: ImportQuestion) => {
    setFromSummary(true);
    go(target);
  };
  const chooseCategory = (category: ImportCategory) => {
    setOtherSize(false);
    update({
      category,
      ...(detailKind(category) !== detailKind(draft.category) ? { detail: '' } : {}),
    });
  };
  const startChange = () => {
    setChanging(true);
    const current = Array.isArray(places)
      ? places.find((p) => p.id === draft.place?.id)
      : undefined;
    setWilaya(current?.wilaya?.id ?? '');
  };
  const send = () => {
    setFailure(null);
    startTransition(async () => {
      try {
        const result = await sendImportRequest(draft, locale);
        if (result.sent) {
          store.clear();
          moved.current = true;
          // « Mon compte » offers this mobile to sign in with.
          const phone = importPhone(draft.phone);
          keepAccountPhone(phone);
          setInvite(result.guest || account === 'guest' ? phone : null);
          setSentTo(result.href);
          return;
        }
        const open = result.error === 'invalid' ? firstOpenQuestion(draft) : null;
        if (open !== null) {
          go(open);
          setProblem(stepProblem(draft, open));
        } else setFailure(result.error);
      } catch {
        setFailure('failed');
      }
    });
  };

  const login = localizedHref('/login', locale, { next: '/import-request' });

  if (sentTo) {
    const next: readonly (readonly [string, string])[] = [
      [
        say(
          `${shopName} vous envoie un prix`,
          `يرسل لك ${shopName} سعرًا`,
          `${shopName} sends you a price`,
        ),
        say(
          'Prix, livraison, acompte et délai',
          'السعر والتوصيل والعربون والمدة',
          'Price, delivery, deposit and delay',
        ),
      ],
      [
        say('Vous acceptez, ou non', 'تقبل، أو لا', 'You accept, or not'),
        say('Sans engagement', 'دون التزام', 'No commitment'),
      ],
      [
        say('Vous versez l’acompte', 'تدفع العربون', 'You pay the deposit'),
        say(
          `${shopName} vous explique comment`,
          `يشرح لك ${shopName} الطريقة`,
          `${shopName} tells you how`,
        ),
      ],
      [
        say('Livraison', 'التوصيل', 'Delivery'),
        say(
          'Le reste se paie à la livraison',
          'يُدفع الباقي عند الاستلام',
          'The rest is paid on delivery',
        ),
      ],
    ];
    return (
      <div className="iq">
        <div className="iq__body iq__sent">
          <span className="iq__ok" aria-hidden="true">
            <Check size={34} weight="bold" />
          </span>
          <h1 ref={heading} tabIndex={-1}>
            {say('Demande envoyée', 'تم إرسال الطلب', 'Request sent')}
          </h1>
          <p className="iq__sub">
            {say(
              `${shopName} l’étudie et vous répond dans vos Messages.`,
              `يدرسه ${shopName} ويرد عليك في رسائلك.`,
              `${shopName} looks into it and answers in your Messages.`,
            )}
          </p>
          <ol className="iq__card iq__next">
            {next.map(([title, body], index) => (
              <li key={title}>
                <i aria-hidden="true">{index + 1}</i>
                <div>
                  <b>{title}</b>
                  <small>{body}</small>
                </div>
              </li>
            ))}
          </ol>
          {invite !== null && (
            <div className="iq__card iq__account">
              <b>
                {say(
                  'Créez votre compte pour ne rien manquer',
                  'أنشئ حسابك حتى لا يفوتك شيء',
                  'Create your account and miss nothing',
                )}
              </b>
              <span>
                {say(
                  `Pour l’instant, la réponse n’arrive que dans ce navigateur. Avec un compte au ${invite}, vous suivez le prix et la livraison depuis n’importe quel appareil, et vous commandez plus vite.`,
                  `حاليًا يصل الرد إلى هذا المتصفح فقط. بحساب على الرقم ${invite} تتابع السعر والتوصيل من أي جهاز، وتطلب أسرع.`,
                  `For now, the answer only comes to this browser. With an account on ${invite}, you follow the price and the delivery from any device, and order faster.`,
                )}
              </span>
              <Link
                className="button button--primary"
                href={`${localizedHref('/account', locale)}#finish`}
              >
                {say('Créer mon compte', 'إنشاء حسابي', 'Create my account')}
              </Link>
            </div>
          )}
        </div>
        <div className="iq__foot">
          <Link
            className={`button ${invite !== null ? 'button--secondary' : 'button--primary'}`}
            href={sentTo}
          >
            {say('Suivre ma demande', 'تتبع طلبي', 'Follow my request')}
          </Link>
          <Link className="button button--secondary" href={localizedHref('/', locale)}>
            {say('Continuer mes achats', 'متابعة التسوق', 'Keep shopping')}
          </Link>
        </div>
      </div>
    );
  }

  const kind = detailKind(draft.category);
  const sizes = kind === 'shoeSize' ? SHOE_SIZES : kind === 'clothesSize' ? CLOTHES_SIZES : null;
  const customSize =
    sizes !== null && (otherSize || (draft.detail !== '' && !sizes.includes(draft.detail)));
  const linkOpen = linkAsked || draft.link !== '';
  const wilayas = Array.isArray(places)
    ? [...new Map(places.map((p) => [p.wilaya?.id, p.wilaya] as const)).values()].flatMap((w) =>
        w ? [w] : [],
      )
    : [];
  const communes = Array.isArray(places) ? places.filter((p) => p.wilaya?.id === wilaya) : [];
  const problems: Record<ImportProblem, string> = {
    product: say(
      'Décrivez le produit en quelques mots (3 caractères au moins).',
      'صف المنتج في بضع كلمات (3 أحرف على الأقل).',
      'Describe the product in a few words (at least 3 characters).',
    ),
    link: say(
      'Ce lien ne semble pas valide : collez l’adresse complète, ou laissez vide.',
      'يبدو أن هذا الرابط غير صالح: الصق العنوان كاملًا، أو اتركه فارغًا.',
      'This link does not look valid: paste the full address, or leave it empty.',
    ),
    category: say('Choisissez une catégorie.', 'اختر فئة.', 'Choose a category.'),
    quantity: say(
      'Indiquez une quantité entre 1 et 999.',
      'أدخل كمية بين 1 و999.',
      'Enter a quantity between 1 and 999.',
    ),
    detail: say(
      `${IMPORT_LIMITS.detail} caractères au plus.`,
      `${IMPORT_LIMITS.detail} حرفًا على الأكثر.`,
      `At most ${IMPORT_LIMITS.detail} characters.`,
    ),
    color: say(
      `Couleur : ${IMPORT_LIMITS.color} caractères au plus.`,
      `اللون: ${IMPORT_LIMITS.color} حرفًا على الأكثر.`,
      `Colour: at most ${IMPORT_LIMITS.color} characters.`,
    ),
    budget: say('Choisissez un budget.', 'اختر ميزانية.', 'Choose a budget.'),
    when: say('Dites-nous pour quand.', 'أخبرنا متى تحتاجه.', 'Tell us when you need it.'),
    place: say(
      'Choisissez la wilaya et la commune.',
      'اختر الولاية والبلدية.',
      'Choose the wilaya and the commune.',
    ),
    firstName: say(
      'Indiquez votre prénom (2 lettres au moins).',
      'أدخل اسمك (حرفان على الأقل).',
      'Enter your first name (at least 2 letters).',
    ),
    lastName: say(
      'Indiquez votre nom (2 lettres au moins).',
      'أدخل لقبك (حرفان على الأقل).',
      'Enter your last name (at least 2 letters).',
    ),
    phone: say(
      'Indiquez un mobile algérien : 05, 06 ou 07 puis 8 chiffres.',
      'أدخل رقم جوال جزائري: 05 أو 06 أو 07 ثم 8 أرقام.',
      'Enter an Algerian mobile: 05, 06 or 07 then 8 digits.',
    ),
  };
  // No account needed (owner, 2026-12-23): signing in is only offered, or asked when it expired.
  const signIn = (account === 'signedOut' || failure === 'auth') && (
    <p className="iq__signin">
      {failure === 'auth'
        ? null
        : say(
            'Pas besoin de compte pour envoyer. Déjà client ?',
            'لا تحتاج إلى حساب للإرسال. لديك حساب؟',
            'No account needed to send. Already a client?',
          )}{' '}
      <Link className="iq__link" href={login}>
        {say('Se connecter', 'تسجيل الدخول', 'Sign in')}
      </Link>
    </p>
  );
  const summary: readonly {
    key: string;
    label: string;
    value: string;
    target: ImportQuestion;
    ltr?: boolean;
  }[] = [
    { key: 'product', label: say('Produit', 'المنتج', 'Product'), value: draft.product, target: 1 },
    ...(draft.link.trim()
      ? [
          {
            key: 'link',
            label: say('Lien', 'الرابط', 'Link'),
            value: draft.link.trim(),
            target: 1 as const,
            ltr: true,
          },
        ]
      : []),
    {
      key: 'details',
      label: say('Détails', 'التفاصيل', 'Details'),
      value: [
        draft.category ? categoryLabel(draft.category, locale) : '',
        draft.detail.trim(),
        draft.color.trim(),
        `×${draft.quantity}`,
      ]
        .filter(Boolean)
        .join(' · '),
      target: 2,
    },
    {
      key: 'budget',
      label: say('Budget', 'الميزانية', 'Budget'),
      value: draft.budget ? budgetLabel(draft.budget, locale) : '',
      target: 4,
    },
    {
      key: 'when',
      label: say('Pour quand', 'متى', 'When'),
      value: draft.when ? whenLabel(draft.when, locale) : '',
      target: 4,
    },
    {
      key: 'delivery',
      label: say('Livraison', 'التوصيل', 'Delivery'),
      value: [
        draft.mode === 'office'
          ? say('Bureau', 'المكتب', 'Office')
          : say('Domicile', 'المنزل', 'Home'),
        draft.place?.commune ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
      target: 5,
    },
    {
      key: 'name',
      label: say('Nom', 'الاسم', 'Name'),
      value: `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim(),
      target: 5,
    },
    {
      key: 'phone',
      label: say('Téléphone', 'الهاتف', 'Phone'),
      value: importPhone(draft.phone) ?? draft.phone.trim(),
      target: 5,
      ltr: true,
    },
  ];

  return (
    <div className="iq">
      <div className="iq__head">
        {step > 1 && (
          <button
            type="button"
            className="iq__back"
            onClick={() => go((step - 1) as ImportStep)}
            aria-label={say('Étape précédente', 'الخطوة السابقة', 'Previous step')}
          >
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
        )}
        <h1>{say('Demande d’importation', 'طلب استيراد', 'Import request')}</h1>
      </div>
      {step <= 5 && (
        <div className="iq__progress">
          <small>{say(`Étape ${step} sur 5`, `الخطوة ${step} من 5`, `Step ${step} of 5`)}</small>
          <div className="iq__track" aria-hidden="true">
            <i style={{ width: `${step * 20}%` }} />
          </div>
        </div>
      )}
      <div className="iq__body">
        {step === 1 && (
          <>
            <h2 ref={heading} tabIndex={-1} className="iq__q">
              {say(
                'Qu’est-ce que vous cherchez ?',
                'ما الذي تبحث عنه؟',
                'What are you looking for?',
              )}
            </h2>
            <p className="iq__sub">
              {say(
                'Quelques mots suffisent. Un lien aide à trouver le bon modèle.',
                'بضع كلمات تكفي. الرابط يساعد على إيجاد الطراز المناسب.',
                'A few words are enough. A link helps find the right model.',
              )}
            </p>
            <label className="iq__label" htmlFor="iq-product">
              {say('En quelques mots', 'في بضع كلمات', 'In a few words')}
            </label>
            <textarea
              id="iq-product"
              className="iq__field"
              rows={3}
              maxLength={IMPORT_LIMITS.product}
              value={draft.product}
              aria-invalid={problem === 'product'}
              placeholder={say(
                'Ex. : baskets Nike Air, noir',
                'مثال: حذاء Nike Air، أسود',
                'E.g. Nike Air sneakers, black',
              )}
              onChange={(e) => update({ product: e.target.value })}
            />
            {linkOpen ? (
              <>
                <label className="iq__label" htmlFor="iq-link">
                  {say(
                    'Lien du produit (facultatif)',
                    'رابط المنتج (اختياري)',
                    'Product link (optional)',
                  )}
                </label>
                <input
                  id="iq-link"
                  ref={(input) => {
                    if (input && focusLink.current) {
                      focusLink.current = false;
                      input.focus();
                    }
                  }}
                  className="iq__field"
                  type="url"
                  inputMode="url"
                  dir="ltr"
                  maxLength={IMPORT_LIMITS.link}
                  value={draft.link}
                  aria-invalid={problem === 'link'}
                  aria-describedby="iq-link-hint"
                  placeholder="https://…"
                  onChange={(e) => update({ link: e.target.value })}
                />
                <small id="iq-link-hint" className="iq__hint">
                  AliExpress, Shein, Temu, Amazon, Instagram, TikTok…
                </small>
              </>
            ) : (
              <button
                type="button"
                className="iq__option"
                onClick={() => {
                  focusLink.current = true;
                  setLinkAsked(true);
                }}
              >
                <span className="iq__option-icon" aria-hidden="true">
                  <LinkIcon size={22} />
                </span>
                <span>
                  <b>{say('Coller un lien', 'الصق رابطًا', 'Paste a link')}</b>
                  <small>AliExpress, Shein, Temu, Amazon, Instagram, TikTok…</small>
                </span>
              </button>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <h2 ref={heading} tabIndex={-1} className="iq__q" id="iq-category">
              {say('C’est quoi ?', 'ما هو؟', 'What is it?')}
            </h2>
            <div className="iq__cats" role="radiogroup" aria-labelledby="iq-category">
              {IMPORT_CATEGORIES.map((category) => {
                const Icon = CATEGORY_ICON[category];
                const on = draft.category === category;
                return (
                  <label key={category} className={`iq__cat${on ? ' is-on' : ''}`}>
                    <input
                      type="radio"
                      name="iq-category"
                      checked={on}
                      onChange={() => chooseCategory(category)}
                    />
                    <Icon size={24} aria-hidden="true" weight={on ? 'fill' : 'regular'} />
                    <span>{categoryLabel(category, locale)}</span>
                  </label>
                );
              })}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h2 ref={heading} tabIndex={-1} className="iq__q">
              {say('Les détails', 'التفاصيل', 'The details')}
            </h2>
            {sizes ? (
              <div role="radiogroup" aria-labelledby="iq-size">
                <span className="iq__label" id="iq-size">
                  {detailLabel(kind, locale)}
                </span>
                <div className="iq__chips">
                  {sizes.map((size) => {
                    const on = !customSize && draft.detail === size;
                    return (
                      <label key={size} className={chip(on)}>
                        <input
                          type="radio"
                          name="iq-size"
                          checked={on}
                          onChange={() => {
                            setOtherSize(false);
                            update({ detail: size });
                          }}
                        />
                        {size}
                      </label>
                    );
                  })}
                  <label className={chip(customSize)}>
                    <input
                      type="radio"
                      name="iq-size"
                      checked={customSize}
                      onChange={() => {
                        setOtherSize(true);
                        update({ detail: '' });
                      }}
                    />
                    {say('Autre', 'أخرى', 'Other')}
                  </label>
                </div>
                {customSize && (
                  <input
                    className="iq__field iq__field--after"
                    aria-label={detailLabel(kind, locale)}
                    maxLength={IMPORT_LIMITS.detail}
                    value={draft.detail}
                    aria-invalid={problem === 'detail'}
                    placeholder={
                      kind === 'shoeSize'
                        ? say('Ex. : 47', 'مثال: 47', 'E.g. 47')
                        : say('Ex. : 3XL', 'مثال: 3XL', 'E.g. 3XL')
                    }
                    onChange={(e) => update({ detail: e.target.value })}
                  />
                )}
              </div>
            ) : (
              <>
                <label className="iq__label" htmlFor="iq-detail">
                  {kind === 'model'
                    ? detailLabel(kind, locale)
                    : `${detailLabel(kind, locale)} ${say('(facultatif)', '(اختياري)', '(optional)')}`}
                </label>
                <input
                  id="iq-detail"
                  className="iq__field"
                  maxLength={IMPORT_LIMITS.detail}
                  value={draft.detail}
                  aria-invalid={problem === 'detail'}
                  placeholder={
                    kind === 'model'
                      ? say(
                          'Ex. : iPhone 13, 128 Go',
                          'مثال: iPhone 13، 128 جيغا',
                          'E.g. iPhone 13, 128 GB',
                        )
                      : say(
                          'Ex. : taille, matière, modèle…',
                          'مثال: المقاس، المادة، الطراز…',
                          'E.g. size, material, model…',
                        )
                  }
                  onChange={(e) => update({ detail: e.target.value })}
                />
              </>
            )}
            <label className="iq__label" htmlFor="iq-color">
              {say('Couleur (facultatif)', 'اللون (اختياري)', 'Colour (optional)')}
            </label>
            <input
              id="iq-color"
              className="iq__field"
              maxLength={IMPORT_LIMITS.color}
              value={draft.color}
              aria-invalid={problem === 'color'}
              placeholder={say('Ex. : noir et rouge', 'مثال: أسود وأحمر', 'E.g. black and red')}
              onChange={(e) => update({ color: e.target.value })}
            />
            <label className="iq__label" htmlFor="iq-quantity">
              {say('Quantité', 'الكمية', 'Quantity')}
            </label>
            <div className="iq__stepper">
              <button
                type="button"
                aria-label={say('Un de moins', 'واحد أقل', 'One less')}
                disabled={draft.quantity <= 1}
                onClick={() => update({ quantity: Math.max(1, draft.quantity - 1) })}
              >
                <Minus size={20} aria-hidden="true" />
              </button>
              <input
                id="iq-quantity"
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                value={draft.quantity || ''}
                aria-invalid={problem === 'quantity'}
                onChange={(e) => update({ quantity: Math.trunc(Number(e.target.value)) || 0 })}
              />
              <button
                type="button"
                aria-label={say('Un de plus', 'واحد أكثر', 'One more')}
                disabled={draft.quantity >= 999}
                onClick={() => update({ quantity: Math.min(999, (draft.quantity || 0) + 1) })}
              >
                <Plus size={20} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
        {step === 4 && (
          <>
            <h2 ref={heading} tabIndex={-1} className="iq__q" id="iq-budget">
              {say('Votre budget ?', 'ميزانيتك؟', 'Your budget?')}
            </h2>
            <div className="iq__chips" role="radiogroup" aria-labelledby="iq-budget">
              {IMPORT_BUDGETS.map((budget) => (
                <label key={budget} className={chip(draft.budget === budget)}>
                  <input
                    type="radio"
                    name="iq-budget"
                    checked={draft.budget === budget}
                    onChange={() => update({ budget })}
                  />
                  {budgetLabel(budget, locale)}
                </label>
              ))}
            </div>
            <h3 className="iq__q iq__q--second" id="iq-when">
              {say('Pour quand ?', 'متى تحتاجه؟', 'When do you need it?')}
            </h3>
            <div className="iq__chips" role="radiogroup" aria-labelledby="iq-when">
              {IMPORT_WHEN.map((when) => (
                <label key={when} className={chip(draft.when === when)}>
                  <input
                    type="radio"
                    name="iq-when"
                    checked={draft.when === when}
                    onChange={() => update({ when })}
                  />
                  {whenLabel(when, locale)}
                </label>
              ))}
            </div>
            <p className="iq__note">
              <Info size={18} weight="fill" aria-hidden="true" />
              <span>
                {say(
                  `C’est un souhait. ${shopName} vous donne le vrai délai avec le prix.`,
                  `هذه رغبة. يعطيك ${shopName} المدة الحقيقية مع السعر.`,
                  `It’s a wish. ${shopName} gives you the real delay with the price.`,
                )}
              </span>
            </p>
          </>
        )}
        {step === 5 && (
          <>
            <h2 ref={heading} tabIndex={-1} className="iq__q">
              {say('Où livrer ?', 'أين نوصل؟', 'Where to deliver?')}
            </h2>
            <div className="iq__card">
              {draft.place && !changing ? (
                <div className="iq__place">
                  <MapPin size={20} weight="fill" aria-hidden="true" />
                  <b>
                    {draft.place.code ? `${draft.place.code} · ` : ''}
                    {draft.place.wilaya}, {draft.place.commune}
                  </b>
                  <button type="button" className="iq__link" onClick={startChange}>
                    {say('Changer', 'تغيير', 'Change')}
                  </button>
                </div>
              ) : places === 'error' ? (
                <p role="alert" className="iq__place-error">
                  {say(
                    'La liste des communes est indisponible pour le moment.',
                    'قائمة البلديات غير متاحة حاليًا.',
                    'The list of communes is not available right now.',
                  )}{' '}
                  <button type="button" className="iq__link" onClick={() => setPlaces(null)}>
                    {say('Réessayer', 'أعد المحاولة', 'Try again')}
                  </button>
                </p>
              ) : !Array.isArray(places) ? (
                <p role="status">{say('Chargement…', 'جارٍ التحميل…', 'Loading…')}</p>
              ) : (
                <div className="iq__selects">
                  <label>
                    {say('Wilaya', 'الولاية', 'Wilaya')}
                    <select value={wilaya} onChange={(e) => setWilaya(e.target.value)}>
                      <option value="">{say('Choisir', 'اختر', 'Choose')}</option>
                      {wilayas.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} — {pretty(w.name[contentLocale(locale)])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {say('Commune', 'البلدية', 'Commune')}
                    <select
                      value={communes.some((p) => p.id === draft.place?.id) ? draft.place?.id : ''}
                      disabled={!wilaya}
                      aria-invalid={problem === 'place'}
                      onChange={(e) => {
                        const chosen = communes.find((p) => p.id === e.target.value);
                        if (!chosen) return;
                        update({ place: asPlace(chosen, locale) });
                        setChanging(false);
                      }}
                    >
                      <option value="">{say('Choisir', 'اختر', 'Choose')}</option>
                      {communes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {pretty(p.name[contentLocale(locale)])}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <div
                className="iq__radios"
                role="radiogroup"
                aria-label={say('Mode de livraison', 'طريقة التوصيل', 'Delivery mode')}
              >
                {(['office', 'home'] as const).map((mode) => (
                  <label key={mode} className={`iq__radio${draft.mode === mode ? ' is-on' : ''}`}>
                    <input
                      type="radio"
                      name="iq-mode"
                      checked={draft.mode === mode}
                      onChange={() => update({ mode })}
                    />
                    <i aria-hidden="true" />
                    {modeLabel(mode, locale)}
                  </label>
                ))}
              </div>
            </div>
            {/* Who it is for, as at checkout (owner, 2026-12-23). */}
            <div className="iq__card">
              <b>{say('Vos coordonnées', 'معلوماتك', 'Your details')}</b>
              <div className="iq__selects">
                <label>
                  {say('Prénom', 'الاسم', 'First name')}
                  <input
                    className="iq__field"
                    dir="auto"
                    autoComplete="given-name"
                    maxLength={IMPORT_LIMITS.name}
                    value={draft.firstName}
                    aria-invalid={problem === 'firstName'}
                    onChange={(e) => update({ firstName: e.target.value })}
                  />
                </label>
                <label>
                  {say('Nom', 'اللقب', 'Last name')}
                  <input
                    className="iq__field"
                    dir="auto"
                    autoComplete="family-name"
                    maxLength={IMPORT_LIMITS.name}
                    value={draft.lastName}
                    aria-invalid={problem === 'lastName'}
                    onChange={(e) => update({ lastName: e.target.value })}
                  />
                </label>
              </div>
              <label className="iq__label" htmlFor="iq-phone">
                {say('Téléphone', 'الهاتف', 'Phone')}
              </label>
              <input
                id="iq-phone"
                className="iq__field"
                type="tel"
                dir="ltr"
                inputMode="tel"
                autoComplete="tel"
                maxLength={IMPORT_LIMITS.phone}
                placeholder="0555000000"
                value={draft.phone}
                aria-invalid={problem === 'phone'}
                aria-describedby="iq-phone-hint"
                onChange={(e) => update({ phone: e.target.value })}
              />
              <small id="iq-phone-hint" className="iq__hint">
                {say(
                  'Mobile algérien : 05, 06 ou 07 puis 8 chiffres.',
                  'جوال جزائري: 05 أو 06 أو 07 ثم 8 أرقام.',
                  'Algerian mobile: 05, 06 or 07 then 8 digits.',
                )}
              </small>
            </div>
          </>
        )}
        {step === 6 && (
          <>
            <h2 ref={heading} tabIndex={-1} className="iq__q">
              {say('Tout est bon ?', 'هل كل شيء صحيح؟', 'All good?')}
            </h2>
            <dl className="iq__card iq__summary">
              {summary.map((row) => (
                <div key={row.key} className="iq__row">
                  <dt>{row.label}</dt>
                  <dd>
                    <span dir={row.ltr ? 'ltr' : undefined}>{row.value}</span>
                    <button
                      type="button"
                      className="iq__link"
                      aria-label={`${say('Modifier', 'تعديل', 'Edit')} : ${row.label}`}
                      onClick={() => edit(row.target)}
                    >
                      {say('Modifier', 'تعديل', 'Edit')}
                    </button>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="iq__note">
              <ShieldCheck size={18} weight="fill" aria-hidden="true" />
              <span>
                {say(
                  'Gratuit et sans engagement : rien n’est commandé tant que vous n’avez pas accepté le prix.',
                  'مجاني ودون التزام: لا يُطلب شيء حتى تقبل السعر.',
                  'Free, no commitment: nothing is ordered until you accept the price.',
                )}
              </span>
            </p>
            {signIn}
          </>
        )}
        {problem && (
          <p className="iq__problem" role="alert">
            {problems[problem]}
          </p>
        )}
        {failure && failure !== 'invalid' && (
          <p className="iq__problem" role="alert">
            {failure === 'auth'
              ? say(
                  'Votre session a expiré : connectez-vous pour envoyer. Vos réponses sont gardées.',
                  'انتهت جلستك: سجّل الدخول للإرسال. إجاباتك محفوظة.',
                  'Your session has ended: sign in to send. Your answers are kept.',
                )
              : say(
                  'Envoi impossible pour le moment. Réessayez dans un instant.',
                  'تعذّر الإرسال حاليًا. أعد المحاولة بعد قليل.',
                  'Could not send right now. Try again in a moment.',
                )}
          </p>
        )}
        {failure === 'invalid' && (
          <p className="iq__problem" role="alert">
            {say(
              'Une réponse est à revoir : vérifiez le récapitulatif.',
              'هناك إجابة تحتاج إلى مراجعة: تحقق من الملخص.',
              'An answer needs a second look: check the summary.',
            )}
          </p>
        )}
      </div>
      <div className="iq__foot">
        {step < 6 ? (
          <button type="button" className="button button--primary" onClick={forward}>
            {step === 5
              ? say('Voir le récapitulatif', 'عرض الملخص', 'See the summary')
              : say('Continuer', 'متابعة', 'Continue')}
          </button>
        ) : (
          <button
            type="button"
            className="button button--primary"
            disabled={pending}
            onClick={send}
          >
            {pending
              ? say('Envoi…', 'جارٍ الإرسال…', 'Sending…')
              : say('Envoyer ma demande', 'إرسال طلبي', 'Send my request')}
          </button>
        )}
      </div>
    </div>
  );
}
