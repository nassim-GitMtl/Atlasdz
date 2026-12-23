'use client';

import Image from 'next/image';
import { useActionState, useState } from 'react';
import { promoteOffersAction, type PromoteState } from '@/app/actions';
import { lang, money, type Locale } from '@/lib/i18n';
import { PROMO_DAYS, PROMO_PERCENTS, promoPrice, promoWindow } from '@/lib/promo-plan';

export interface PromoteOffer {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly imageUrl: string | null;
  readonly priceMinor: number;
  /** The running promotion, if any. */
  readonly promo: { readonly priceMinor: number; readonly endsAt: string } | null;
  readonly packsOnly: boolean;
}

/**
 * « Mettre en promo » (owner, 2026-12-23, canvas AUSBq5b2AN5nG175oMzi8v): the products, the cut
 * in one tap, the duration in one tap, what shoppers will see, one button.
 */
export function PromoteForm({
  locale,
  offers,
  preselected,
}: {
  readonly locale: Locale;
  readonly offers: readonly PromoteOffer[];
  readonly preselected: readonly string[];
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [state, action, pending] = useActionState<PromoteState, FormData>(promoteOffersAction, {});
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(preselected.filter((id) => offers.some((o) => o.id === id && !o.packsOnly))),
  );
  const [percent, setPercent] = useState<number>(20);
  const [days, setDays] = useState<number>(7);
  const failed = new Map(state.failed?.map((item) => [item.id, item.reason]));
  const picked = offers.filter((o) => chosen.has(o.id));
  const first = picked[0];
  const endDate = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-DZ' : `${locale}-DZ`, {
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  }).format(new Date(promoWindow(days).endsAt));
  const toggle = (id: string) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const reason = (value: string) =>
    value === 'tooSmall'
      ? say(
          'Remise refusée : au moins 5 % sous votre prix habituel (ou sous l’ancien prix si vous l’avez augmenté ces 30 derniers jours).',
          'تخفيض مرفوض: 5٪ على الأقل تحت سعرك المعتاد (أو تحت السعر القديم إن رفعته خلال 30 يوماً).',
          'Refused: at least 5 % below your usual price (or the old price if you raised it in the last 30 days).',
        )
      : value === 'packsOnly'
        ? say(
            'Vendu en lots seulement : la promotion porte sur le prix à l’unité.',
            'يُباع بالحزم فقط: التخفيض على سعر القطعة.',
            'Sold in packs only: the sale applies to the unit price.',
          )
        : value === 'conflict'
          ? say(
              'Modifiée ailleurs : rechargez la page.',
              'عُدّل في مكان آخر: أعد التحميل.',
              'Changed elsewhere: reload.',
            )
          : say('Non enregistrée, réessayez.', 'لم يُحفظ، أعد المحاولة.', 'Not saved, try again.');

  return (
    <form action={action} className="promote">
      <input type="hidden" name="percent" value={percent} />
      <input type="hidden" name="days" value={days} />
      {(state.saved ?? 0) > 0 && (
        <p className="notice success" role="status">
          {say(
            `Promotion en ligne sur ${state.saved} produit(s). Vous pouvez l’arrêter à tout moment.`,
            `التخفيض مفعّل على ${state.saved} منتج. يمكنك إيقافه في أي وقت.`,
            `Sale live on ${state.saved} product(s). You can stop it at any time.`,
          )}
        </p>
      )}
      {(state.stopped ?? 0) > 0 && (
        <p className="notice success" role="status">
          {say(
            `Promotion arrêtée sur ${state.stopped} produit(s).`,
            `أُوقف التخفيض على ${state.stopped} منتج.`,
            `Sale stopped on ${state.stopped} product(s).`,
          )}
        </p>
      )}
      {state.error === 'choice' && (
        <p className="notice error" role="alert">
          {say(
            'Choisissez au moins un produit.',
            'اختر منتجاً واحداً على الأقل.',
            'Choose at least one product.',
          )}
        </p>
      )}
      <div className="promote__main">
        <section className="panel promote__step">
          <h2>
            1 · {say('Produits', 'المنتجات', 'Products')} <small>({picked.length})</small>
          </h2>
          <ul className="promote__list">
            {offers.map((offer) => {
              const on = chosen.has(offer.id);
              const why = failed.get(offer.id);
              return (
                <li key={offer.id} className={on ? 'is-on' : undefined}>
                  <label>
                    <input
                      type="checkbox"
                      name="offer"
                      value={`${offer.id}:${offer.version}`}
                      checked={on}
                      disabled={offer.packsOnly}
                      onChange={() => toggle(offer.id)}
                    />
                    {offer.imageUrl ? (
                      <Image
                        className="product-thumbnail"
                        src={offer.imageUrl}
                        alt=""
                        width={44}
                        height={44}
                      />
                    ) : (
                      <span className="product-thumbnail" aria-hidden="true" />
                    )}
                    <span className="promote__name">
                      <strong>{offer.title}</strong>
                      {offer.promo && (
                        <small className="promote__running">
                          {say('En promo', 'في تخفيض', 'On sale')} :{' '}
                          {money(offer.promo.priceMinor, locale)}
                        </small>
                      )}
                      {offer.packsOnly && (
                        <small>
                          {say('Vendu en lots seulement', 'يُباع بالحزم فقط', 'Packs only')}
                        </small>
                      )}
                      {why && <small className="promote__error">{reason(why)}</small>}
                    </span>
                    <span className="promote__prices" dir="ltr">
                      <span>{money(offer.priceMinor, locale)}</span>
                      {on && (
                        <>
                          <span aria-hidden="true">→</span>
                          <strong>{money(promoPrice(offer.priceMinor, percent), locale)}</strong>
                        </>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="panel promote__step">
          <h2>2 · {say('Remise', 'التخفيض', 'Discount')}</h2>
          <div className="chip-row" role="group" aria-label={say('Remise', 'التخفيض', 'Discount')}>
            {PROMO_PERCENTS.map((value) => (
              <button
                key={value}
                type="button"
                className={`promote__chip${percent === value ? ' is-on' : ''}`}
                aria-pressed={percent === value}
                onClick={() => setPercent(value)}
              >
                −{value} %
              </button>
            ))}
          </div>
        </section>
        <section className="panel promote__step">
          <h2>3 · {say('Durée', 'المدة', 'Duration')}</h2>
          <div className="chip-row" role="group" aria-label={say('Durée', 'المدة', 'Duration')}>
            {PROMO_DAYS.map((value) => (
              <button
                key={value}
                type="button"
                className={`promote__chip${days === value ? ' is-on' : ''}`}
                aria-pressed={days === value}
                onClick={() => setDays(value)}
              >
                {value === 7
                  ? say('1 semaine', 'أسبوع', '1 week')
                  : value === 14
                    ? say('2 semaines', 'أسبوعان', '2 weeks')
                    : value === 30
                      ? say('1 mois', 'شهر', '1 month')
                      : say(`${value} jours`, `${value} أيام`, `${value} days`)}
              </button>
            ))}
          </div>
          <p className="promote__hint">
            {say(
              `Commence maintenant, se termine le ${endDate} à 23 h 59. Ensuite le prix revient tout seul à votre prix habituel.`,
              `يبدأ الآن وينتهي في ${endDate} على 23:59. بعدها يعود السعر تلقائياً إلى سعرك المعتاد.`,
              `Starts now, ends on ${endDate} at 23:59. Then the price goes back to your usual price.`,
            )}
          </p>
        </section>
      </div>
      <aside className="promote__side">
        <section className="panel promote__preview">
          <h2>{say('Ce que verront les clients', 'ما سيراه الزبائن', 'What shoppers will see')}</h2>
          {first ? (
            <div className="promote__card">
              <div className="promote__photo">
                {first.imageUrl && <Image src={first.imageUrl} alt="" width={320} height={240} />}
                <span className="promote__badge">−{percent} %</span>
              </div>
              <strong>{first.title}</strong>
              <p dir="ltr">
                <b>{money(promoPrice(first.priceMinor, percent), locale)}</b>{' '}
                <s>{money(first.priceMinor, locale)}</s>
              </p>
              <small>
                {say('Se termine dans', 'ينتهي خلال', 'Ends in')} {days} {say('j', 'ي', 'd')}
              </small>
            </div>
          ) : (
            <p>{say('Cochez un produit.', 'اختر منتجاً.', 'Tick a product.')}</p>
          )}
          <p className="promote__hint">
            {say(
              'Affiché dans : la rangée « Promotions » de l’accueil, la page Promotions, la fiche produit et l’app.',
              'يظهر في: قسم « العروض » في الرئيسية، صفحة العروض، صفحة المنتج والتطبيق.',
              'Shown in: the home « Promotions » row, the Deals page, the product page and the app.',
            )}
          </p>
        </section>
        <button
          className="button full promote__go"
          type="submit"
          disabled={pending || picked.length === 0}
        >
          {pending
            ? say('Enregistrement…', 'جارٍ الحفظ…', 'Saving…')
            : say(
                `Lancer la promo sur ${picked.length} produit${picked.length > 1 ? 's' : ''}`,
                `إطلاق التخفيض على ${picked.length} منتج`,
                `Start the sale on ${picked.length} product${picked.length > 1 ? 's' : ''}`,
              )}
        </button>
        {picked.some((o) => o.promo) && (
          <button
            className="button secondary full"
            type="submit"
            name="intent"
            value="stop"
            disabled={pending}
          >
            {say(
              'Arrêter la promo des produits cochés',
              'إيقاف التخفيض للمنتجات المحددة',
              'Stop the sale on ticked products',
            )}
          </button>
        )}
        <p className="promote__hint">
          {say(
            'Le prix barré montré aux clients est votre prix habituel. Si vous l’avez augmenté ces 30 derniers jours, c’est l’ancien prix qui compte.',
            'السعر المشطوب هو سعرك المعتاد. إن رفعته خلال آخر 30 يوماً، يُحتسب السعر القديم.',
            'The struck price shoppers see is your usual price. If you raised it in the last 30 days, the old price counts.',
          )}
        </p>
      </aside>
    </form>
  );
}
