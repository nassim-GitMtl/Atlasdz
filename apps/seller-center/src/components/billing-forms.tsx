'use client';
import { useActionState, useState } from 'react';
import {
  cancelPromotionAction,
  planAction,
  promoteAction,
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
    state.error === 'promoted'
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

type Kind = 'SEARCH' | 'CATEGORY' | 'HOME' | 'SHOP';

/**
 * Promotion request (approved canvas, "Mettre en avant"): a product, where to show it, how
 * long; the total is the day price times the days (a featured shop is sold by the week). Pro:
 * the month's first promotion of up to 7 days is free.
 */
export function PromoteForm({
  locale,
  offers,
  prices,
  freeAvailable,
}: {
  readonly locale: Locale;
  readonly offers: readonly {
    readonly id: string;
    readonly title: string;
    readonly category: string;
  }[];
  readonly prices: Readonly<Record<Kind, number>>;
  readonly freeAvailable: boolean;
}) {
  const [state, action, pending] = useActionState(promoteAction, {});
  const [kind, setKind] = useState<Kind>(offers.length ? 'SEARCH' : 'SHOP');
  const [offerId, setOfferId] = useState(offers[0]?.id ?? '');
  const [days, setDays] = useState(7);
  const category = offers.find((o) => o.id === offerId)?.category ?? '';
  const choices = kind === 'SHOP' ? [7, 14, 28] : [3, 7, 30];
  const chosenDays = choices.includes(days) ? days : (choices[1] ?? 7);
  const free = freeAvailable && kind !== 'SHOP' && chosenDays <= 7;
  const total = free
    ? 0
    : Math.round((kind === 'SHOP' ? prices.SHOP / 7 : prices[kind]) * chosenDays);
  const places: readonly { kind: Kind; title: string; hint: string; price: string }[] = [
    {
      kind: 'SEARCH',
      title: lang(locale, 'Recherche', 'البحث', 'Search'),
      hint: lang(
        locale,
        'En tête des résultats quand on cherche un mot de votre produit',
        'في أعلى النتائج عند البحث عن كلمة من منتجك',
        'At the top of results when people search a word of your product',
      ),
      price: `${money(prices.SEARCH, locale)} / ${lang(locale, 'jour', 'يوم', 'day')}`,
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
      price: `${money(prices.CATEGORY, locale)} / ${lang(locale, 'jour', 'يوم', 'day')}`,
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
      price: `${money(prices.HOME, locale)} / ${lang(locale, 'jour', 'يوم', 'day')}`,
    },
    {
      kind: 'SHOP',
      title: lang(locale, 'Boutique à la une', 'متجر مميّز', 'Featured shop'),
      hint: lang(
        locale,
        'Votre boutique dans « Boutiques à la une » de l’accueil',
        'متجرك في « متاجر مميّزة » بالصفحة الرئيسية',
        'Your shop in “Featured shops” on the home page',
      ),
      price: `${money(prices.SHOP, locale)} / ${lang(locale, 'semaine', 'أسبوع', 'week')}`,
    },
  ];
  return (
    <form action={action} className="promote-form panel panel--pad">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="days" value={chosenDays} />
      {kind !== 'SHOP' && (
        <div className="field">
          <label htmlFor="promote-offer">{lang(locale, 'Produit', 'المنتج', 'Product')}</label>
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
        {places
          .filter((p) => p.kind === 'SHOP' || offers.length > 0)
          .map((p) => (
            <label key={p.kind} className={`promote-place${kind === p.kind ? ' is-on' : ''}`}>
              <input
                type="radio"
                name="place"
                checked={kind === p.kind}
                onChange={() => setKind(p.kind)}
              />
              <span>
                <strong>{p.title}</strong>
                <small>{p.hint}</small>
              </span>
              <strong>{p.price}</strong>
            </label>
          ))}
      </fieldset>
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
            {kind === 'SHOP'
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
          {money(total, locale)}
          {free && (
            <small>
              {' '}
              {lang(locale, '(offerte avec Pro)', '(مجانية مع Pro)', '(free with Pro)')}
            </small>
          )}
        </strong>
      </div>
      <button className="button" type="submit" disabled={pending}>
        {lang(locale, 'Lancer la mise en avant', 'إطلاق الإبراز', 'Start the promotion')}
      </button>
      <p className="muted">
        {lang(
          locale,
          'Elle démarre dès que l’équipe la valide (souvent dans la journée). Le produit doit être en stock.',
          'تبدأ بعد موافقة الفريق (غالبًا في اليوم نفسه). يجب أن يكون المنتج متوفرًا.',
          'It starts once the team approves it (usually the same day). The product must be in stock.',
        )}
      </p>
      <Feedback state={state} locale={locale} />
    </form>
  );
}
