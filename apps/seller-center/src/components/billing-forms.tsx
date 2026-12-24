'use client';
import { keepFields } from '@/lib/keep-fields';
import { SaveButton } from '@/components/save-button';
import { useActionState, useState } from 'react';
import {
  autoRenewAction,
  adTopupAction,
  proBannerAction,
  cancelPromotionAction,
  planAction,
  promoteAction,
  renewPromotionAction,
  type BillingState,
} from '@/app/billing-actions';
import { lang, money, type Locale } from '@/lib/i18n';

function Feedback({ state, locale }: { readonly state: BillingState; readonly locale: Locale }) {
  if (state.done)
    return (
      <p role="status" className="notice success">
        {lang(locale, 'C’est noté.', 'تم التسجيل.', 'Done.')}
      </p>
    );
  if (!state.error) return null;
  const text =
    state.error === 'full'
      ? lang(
          locale,
          'Cet emplacement vient d’être réservé. Actualisez les disponibilités.',
          'تم حجز هذا الموضع للتو. حدّث التوفر.',
          'This placement was just reserved. Refresh availability.',
        )
      : state.error === 'promoted'
        ? lang(
            locale,
            'Ce produit est déjà mis en avant ici (ou en attente).',
            'هذا المنتج مُبرز هنا بالفعل (أو قيد الانتظار).',
            'This product is already promoted here (or waiting).',
          )
        : state.error === 'outOfStock'
          ? lang(
              locale,
              'Produit en rupture : remettez du stock d’abord.',
              'المنتج نافد: أضف مخزونًا أولًا.',
              'Out of stock: restock it first.',
            )
          : lang(
              locale,
              'Non enregistré, réessayez dans un instant.',
              'لم يُحفظ، أعد المحاولة بعد قليل.',
              'Not saved, try again in a moment.',
            );
  return (
    <p role="alert" className="notice error">
      {text}
    </p>
  );
}

/** "Passer à Pro" / "Revenir au Gratuit". */
export function PlanButton({
  locale,
  plan,
  label,
  primary = false,
}: {
  readonly locale: Locale;
  readonly plan: 'FREE' | 'PRO';
  readonly label: string;
  readonly primary?: boolean;
}) {
  const [state, action, pending] = useActionState(planAction, {});
  return (
    <form action={action} className="plan-form">
      <input type="hidden" name="plan" value={plan} />
      <button className={primary ? 'button' : 'button secondary'} type="submit" disabled={pending}>
        {label}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

export function CancelPromotionButton({
  locale,
  promotionId,
}: {
  readonly locale: Locale;
  readonly promotionId: string;
}) {
  const [state, action, pending] = useActionState(cancelPromotionAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="promotionId" value={promotionId} />
      <button className="link-button" type="submit" disabled={pending}>
        {lang(locale, 'Annuler', 'إلغاء', 'Cancel')}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

type Kind = 'SEARCH' | 'CATEGORY' | 'HOME' | 'SHOP' | 'PRODUCT' | 'CART' | 'BANNER' | 'PACK';
type Placement = Exclude<Kind, 'PACK'>;
const PLACE_ORDER: readonly Kind[] = [
  'PACK',
  'SEARCH',
  'CATEGORY',
  'HOME',
  'PRODUCT',
  'CART',
  'BANNER',
  'SHOP',
];

export function AdTopupForm({ locale }: { readonly locale: Locale }) {
  const [state, action, pending] = useActionState(adTopupAction, {});
  return (
    <form action={action} className="ad-topup">
      <label>
        {lang(locale, 'Montant versé (DA)', 'المبلغ المدفوع (دج)', 'Amount sent (DA)')}
        <input name="amount" inputMode="decimal" required dir="ltr" />
      </label>
      <label>
        {lang(locale, 'Mode de paiement', 'طريقة الدفع', 'Payment method')}
        <select name="method">
          <option value="CCP">CCP</option>
          <option value="BARIDIMOB">BaridiMob</option>
          <option value="TRANSFER">{lang(locale, 'Virement', 'تحويل', 'Transfer')}</option>
        </select>
      </label>
      <label>
        {lang(locale, 'Référence du versement', 'مرجع الدفع', 'Payment reference')}
        <input name="reference" minLength={3} maxLength={120} required />
      </label>
      <button className="button secondary" disabled={pending}>
        {lang(locale, 'Déclarer le versement', 'التصريح بالدفع', 'Declare payment')}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

export function ProBannerForm({
  locale,
  text,
}: {
  readonly locale: Locale;
  readonly text: string | null;
}) {
  const [state, action, pending] = useActionState(proBannerAction, {});
  return (
    <form action={action} className="form-grid">
      <label htmlFor="pro-banner">
        {lang(
          locale,
          'Bannière de votre boutique (3–160 caractères, vide pour retirer)',
          'لافتة متجرك (3–160 حرفًا، اتركه فارغًا للإزالة)',
          'Your shop banner (3–160 characters, blank to remove)',
        )}
      </label>
      <textarea id="pro-banner" name="text" maxLength={160} defaultValue={text ?? ''} />
      <SaveButton
        className="button secondary"
        locale={locale}
        pending={pending}
        result={state}
        ok={!!state.done && !state.error}
      >
        {lang(locale, 'Enregistrer la bannière', 'حفظ اللافتة', 'Save banner')}
      </SaveButton>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

/** "Renouveler" an ended promotion (or pack), at today's prices. */
export function RenewButton({
  locale,
  promotionId,
}: {
  readonly locale: Locale;
  readonly promotionId: string;
}) {
  const [state, action, pending] = useActionState(renewPromotionAction, {});
  return (
    <form action={action} className="promote-inline">
      <input type="hidden" name="promotionId" value={promotionId} />
      <button className="button small" type="submit" disabled={pending}>
        {lang(locale, 'Renouveler', 'تجديد', 'Renew')}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

/** Renew automatically at the end: on or off. */
export function AutoRenewToggle({
  locale,
  promotionId,
  on,
}: {
  readonly locale: Locale;
  readonly promotionId: string;
  readonly on: boolean;
}) {
  const [state, action, pending] = useActionState(autoRenewAction, {});
  return (
    <form action={action} className="promote-inline">
      <input type="hidden" name="promotionId" value={promotionId} />
      <input type="hidden" name="on" value={on ? 'no' : 'yes'} />
      <button className="button secondary small" type="submit" disabled={pending}>
        {on
          ? lang(locale, 'Arrêter le renouvellement', 'إيقاف التجديد', 'Stop renewing')
          : lang(locale, 'Renouveler automatiquement', 'تجديد تلقائي', 'Renew automatically')}
      </button>
      <Feedback state={state} locale={locale} />
    </form>
  );
}

/** "Mettre en avant" (approved canvas YEVnbbDVTb8z5Pbt2DvmNk): place, pack, start, renewal. */
export function PromoteForm({
  locale,
  offers,
  prices,
  packDiscountBps,
  autoStart,
  today,
  freeAvailable,
  capacity,
  taken,
  allowed,
}: {
  readonly locale: Locale;
  readonly offers: readonly {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly categorySlug: string | null;
  }[];
  readonly prices: Readonly<Record<Placement, number>>;
  readonly packDiscountBps: number;
  readonly autoStart: boolean;
  /** Today in Algiers (YYYY-MM-DD): the earliest start. */
  readonly today: string;
  readonly freeAvailable: boolean;
  readonly capacity: Readonly<Record<Placement, number | null>>;
  readonly taken: readonly { kind: Placement; categorySlug: string | null; count: number }[];
  /** Places this shop may buy (staff can close some per shop). */
  readonly allowed: Readonly<Record<Placement, boolean>>;
}) {
  const [state, action, pending] = useActionState(promoteAction, {});
  const open = (place: Kind) =>
    place === 'PACK' ? allowed.SEARCH && allowed.CATEGORY && allowed.HOME : allowed[place];
  const [kind, setKind] = useState<Kind>(
    offers.length && open('PACK') ? 'PACK' : open('SHOP') ? 'SHOP' : 'SEARCH',
  );
  const [offerId, setOfferId] = useState(offers[0]?.id ?? '');
  const [days, setDays] = useState(7);
  const category = offers.find((o) => o.id === offerId)?.category ?? '';
  const choices = kind === 'SHOP' || kind === 'BANNER' ? [7, 14, 28] : [3, 7, 14, 30];
  const chosenDays = choices.includes(days) ? days : 7;
  const free =
    freeAvailable && kind !== 'SHOP' && kind !== 'BANNER' && kind !== 'PACK' && chosenDays <= 7;
  const packDay = Math.round(
    ((prices.SEARCH + prices.CATEGORY + prices.HOME) * (10_000 - packDiscountBps)) / 10_000,
  );
  const perDay =
    kind === 'PACK'
      ? packDay
      : kind === 'SHOP' || kind === 'BANNER'
        ? prices[kind] / 7
        : prices[kind];
  const selectedCategory = offers.find((o) => o.id === offerId)?.categorySlug;
  const remaining = (place: Placement) => {
    const limit = capacity[place];
    if (limit === null) return null;
    const count = taken
      .filter(
        (item) =>
          item.kind === place &&
          (!['CATEGORY', 'PRODUCT', 'BANNER'].includes(place) ||
            item.categorySlug === selectedCategory),
      )
      .reduce((sum, item) => sum + item.count, 0);
    return Math.max(0, limit - count);
  };
  const full =
    kind === 'PACK'
      ? ['CATEGORY', 'HOME'].some((place) => remaining(place as Placement) === 0)
      : remaining(kind) === 0;
  const total = free ? 0 : Math.round(perDay * chosenDays);
  const day = lang(locale, 'jour', 'يوم', 'day');
  const week = lang(locale, 'semaine', 'أسبوع', 'week');
  // A place whose price is 0 (set in the admin) is simply free.
  const gratis = lang(locale, 'Gratuit', 'مجاني', 'Free');
  const cost = (minor: number, unit: string) =>
    minor === 0 ? gratis : `${money(minor, locale)} / ${unit}`;
  const latest = new Date(Date.parse(`${today}T12:00:00Z`) + 60 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const places: readonly {
    kind: Kind;
    title: string;
    hint: string;
    price: string;
    tag?: string;
  }[] = [
    {
      kind: 'PRODUCT',
      title: lang(locale, 'Produits similaires', 'منتجات مشابهة', 'Similar products'),
      hint: lang(
        locale,
        'Sur les fiches de la même catégorie',
        'على صفحات منتجات الفئة نفسها',
        'On product pages in the same category',
      ),
      price: cost(prices.PRODUCT, day),
    },
    {
      kind: 'CART',
      title: lang(locale, 'Panier', 'السلة', 'Cart'),
      hint: lang(
        locale,
        'Suggestions sous le panier, sans interrompre la commande',
        'اقتراحات أسفل السلة دون مقاطعة الطلب',
        'Suggestions below the cart, without interrupting checkout',
      ),
      price: cost(prices.CART, day),
    },
    {
      kind: 'BANNER',
      title: lang(locale, 'Bannière de catégorie', 'لافتة الفئة', 'Category banner'),
      hint: lang(
        locale,
        'Un texte court, toujours validé par notre équipe',
        'نص قصير يراجعه فريقنا دائمًا',
        'A short headline, always reviewed by our team',
      ),
      price: cost(prices.BANNER, week),
    },
    {
      kind: 'PACK',
      title: lang(locale, 'Pack visibilité', 'باقة الظهور', 'Visibility pack'),
      hint: lang(
        locale,
        'Recherche + Catégorie + Accueil en même temps',
        'البحث + الفئة + الرئيسية معًا',
        'Search + Category + Home page together',
      ),
      price: cost(packDay, day),
      ...(packDay > 0 ? { tag: `−${packDiscountBps / 100} %` } : {}),
    },
    {
      kind: 'SEARCH',
      title: lang(locale, 'Recherche', 'البحث', 'Search'),
      hint: lang(
        locale,
        'En tête des résultats quand on cherche un mot de votre produit',
        'في أعلى النتائج عند البحث عن كلمة من منتجك',
        'At the top of results when people search a word of your product',
      ),
      price: cost(prices.SEARCH, day),
    },
    {
      kind: 'CATEGORY',
      title: lang(locale, 'Catégorie', 'الفئة', 'Category'),
      hint: category
        ? lang(
            locale,
            `En tête de « ${category} »`,
            `في أعلى « ${category} »`,
            `At the top of “${category}”`,
          )
        : lang(locale, 'En tête de sa catégorie', 'في أعلى فئته', 'At the top of its category'),
      price: cost(prices.CATEGORY, day),
    },
    {
      kind: 'HOME',
      title: lang(locale, 'Accueil', 'الصفحة الرئيسية', 'Home page'),
      hint: lang(
        locale,
        'Dans « Produits sponsorisés » de la page d’accueil',
        'في « منتجات مموّلة » بالصفحة الرئيسية',
        'In “Sponsored products” on the home page',
      ),
      price: cost(prices.HOME, day),
    },
    {
      kind: 'SHOP',
      title: lang(locale, 'Boutique à la une', 'متجر مميّز', 'Featured shop'),
      hint: lang(
        locale,
        'Votre boutique en haut de l’accueil, avec vos photos',
        'متجرك في أعلى الصفحة الرئيسية مع صورك',
        'Your shop at the top of the home page, with your photos',
      ),
      price: cost(prices.SHOP, week),
    },
  ];
  return (
    <form action={action} onSubmit={keepFields(action)} className="promote-form panel panel--pad">
      <h2>{lang(locale, 'Nouvelle mise en avant', 'إبراز جديد', 'New promotion')}</h2>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="days" value={chosenDays} />
      {kind !== 'SHOP' && (
        <div className="field">
          <label htmlFor="promote-offer">
            {lang(
              locale,
              'Produit (les vôtres, en stock)',
              'المنتج (منتجاتك المتوفرة)',
              'Product (yours, in stock)',
            )}
          </label>
          <select
            id="promote-offer"
            name="offerId"
            value={offerId}
            onChange={(event) => setOfferId(event.target.value)}
          >
            {offers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </div>
      )}
      <fieldset className="promote-places">
        <legend>{lang(locale, 'Où le montrer', 'أين يظهر', 'Where to show it')}</legend>
        {[...places]
          // The pack first (best price), then each place from the most seen.
          .sort((a, b) => PLACE_ORDER.indexOf(a.kind) - PLACE_ORDER.indexOf(b.kind))
          .filter((p) => (p.kind === 'SHOP' || offers.length > 0) && open(p.kind))
          .map((p) => (
            <label key={p.kind} className={`promote-place${kind === p.kind ? ' is-on' : ''}`}>
              <input
                type="radio"
                name="place"
                checked={kind === p.kind}
                onChange={() => setKind(p.kind)}
              />
              <span>
                <strong>
                  {p.title}
                  {p.tag && <span className="promote-tag">{p.tag}</span>}
                </strong>
                <small>{p.hint}</small>
                {p.kind !== 'PACK' && remaining(p.kind) !== null && (
                  <small className={remaining(p.kind) === 0 ? 'promote-full' : undefined}>
                    {remaining(p.kind) === 0
                      ? lang(locale, 'Complet pour le moment', 'مكتمل حاليًا', 'Full for now')
                      : lang(
                          locale,
                          `${remaining(p.kind)} place(s) disponible(s) maintenant`,
                          `${remaining(p.kind)} موضع متاح الآن`,
                          `${remaining(p.kind)} slot(s) available now`,
                        )}
                  </small>
                )}
              </span>
              <strong>{p.price}</strong>
            </label>
          ))}
      </fieldset>
      {kind === 'BANNER' && (
        <div className="field">
          <label htmlFor="promote-headline">
            {lang(locale, 'Texte de la bannière', 'نص اللافتة', 'Banner headline')}
          </label>
          <input id="promote-headline" name="headline" minLength={3} maxLength={80} required />
        </div>
      )}
      <fieldset className="promote-days">
        <legend>{lang(locale, 'Durée', 'المدة', 'Duration')}</legend>
        {choices.map((d) => (
          <label key={d} className={`promote-chip${chosenDays === d ? ' is-on' : ''}`}>
            <input
              type="radio"
              name="length"
              checked={chosenDays === d}
              onChange={() => setDays(d)}
            />
            {kind === 'SHOP' || kind === 'BANNER'
              ? lang(
                  locale,
                  `${d / 7} semaine${d > 7 ? 's' : ''}`,
                  `${d / 7} أسبوع`,
                  `${d / 7} week${d > 7 ? 's' : ''}`,
                )
              : lang(locale, `${d} jours`, `${d} أيام`, `${d} days`)}
          </label>
        ))}
      </fieldset>
      <div className="promote-when">
        <div className="field">
          <label htmlFor="promote-start">
            {lang(locale, 'Jour de début', 'يوم البداية', 'Start day')}
          </label>
          <input id="promote-start" type="date" name="startsOn" min={today} max={latest} required />
        </div>
        <label className="promote-check">
          <input type="checkbox" name="autoRenew" value="yes" />
          {lang(
            locale,
            'Renouveler automatiquement à la fin',
            'التجديد تلقائيًا عند الانتهاء',
            'Renew automatically at the end',
          )}
        </label>
      </div>
      <div className="promote-total">
        <span>
          {lang(
            locale,
            'Total ajouté à votre relevé',
            'المبلغ المضاف إلى كشفك',
            'Added to your statement',
          )}
        </span>
        <strong>
          {total === 0 && !free ? gratis : money(total, locale)}
          {free && (
            <small>
              {' '}
              {lang(locale, '(offerte avec Pro)', '(مجانية مع Pro)', '(free with Pro)')}
            </small>
          )}
        </strong>
      </div>
      {full && (
        <p role="status">
          {lang(
            locale,
            'Cet emplacement est complet. Choisissez-en un autre.',
            'هذا الموضع ممتلئ. اختر موضعًا آخر.',
            'This placement is full. Choose another.',
          )}
        </p>
      )}
      <button className="button" type="submit" disabled={pending || full}>
        {autoStart
          ? lang(locale, 'Lancer la mise en avant', 'إطلاق الإبراز', 'Start the promotion')
          : lang(locale, 'Demander la mise en avant', 'طلب الإبراز', 'Request the promotion')}
      </button>
      <p className="muted">
        {autoStart
          ? lang(
              locale,
              'Elle démarre tout de suite, ou le jour choisi. Si le produit est épuisé, elle se met en pause et vos jours ne sont pas décomptés.',
              'يبدأ فورًا أو في اليوم المختار. إذا نفد المنتج يتوقف ولا تُحسب أيامك.',
              'It starts right away, or on the day you chose. If the product sells out, it pauses and your days are not counted.',
            )
          : lang(
              locale,
              'Elle démarre le jour choisi, une fois validée par l’équipe. Si le produit est épuisé, elle se met en pause et vos jours ne sont pas décomptés.',
              'يبدأ في اليوم المختار بعد موافقة الفريق. إذا نفد المنتج يتوقف ولا تُحسب أيامك.',
              'It starts on the day you chose, once the team approves it. If the product sells out, it pauses and your days are not counted.',
            )}
      </p>
      <Feedback state={state} locale={locale} />
    </form>
  );
}
