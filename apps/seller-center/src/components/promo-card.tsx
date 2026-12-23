'use client';

import Image from 'next/image';
import { useState, type MouseEvent } from 'react';
import type { SellerOffer } from '@atlas/contracts';
import { intlLocale, lang, money, type Locale } from '@/lib/i18n';
import { moneyToMinor } from '@/lib/offer-input';
import {
  algiersDay,
  chipDays,
  datesProblem,
  draftFromPromotion,
  extendEnd,
  promoFigures,
  promoPhase,
  referencePrice,
  timeUntil,
} from '@/lib/promo-card';
import { PROMO_DAYS, PROMO_PERCENTS, promoPrice } from '@/lib/promo-plan';

export interface PromoProduct {
  readonly title: string;
  readonly imageUrl: string | null;
}

/**
 * The offer page's « Promotion » card (owner-approved canvas HRvYYzU9CywwtLmrhpSwxh): the cut
 * and the duration in one tap each, the reference price and the 5 % rule before sending, what
 * shoppers will see; a running promotion shows its real end with Prolonger / Modifier / Arrêter.
 */
export function PromoCard({
  locale,
  offer,
  typedPriceMinor,
  product,
}: {
  readonly locale: Locale;
  readonly offer?: SellerOffer | undefined;
  /** The price typed in « Prix et stock » (undefined while it is not a valid amount). */
  readonly typedPriceMinor: number | undefined;
  readonly product?: PromoProduct | undefined;
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [now] = useState(() => Date.now());
  const promotion = offer?.promotion ?? null;
  const phase = promoPhase(promotion, now);
  const live = promotion !== null && (phase === 'running' || phase === 'scheduled');
  const savedReference = referencePrice(undefined, offer);
  const opened =
    live && savedReference !== undefined ? draftFromPromotion(promotion, savedReference) : null;
  const [editing, setEditing] = useState(!live);
  const [percent, setPercent] = useState<number | null>(opened ? opened.percent : 20);
  const [customText, setCustomText] = useState(
    opened?.customMinor ? String(opened.customMinor / 100) : '',
  );
  const [days, setDays] = useState<number | null>(opened ? null : 7);
  const [start, setStart] = useState(opened?.start ?? algiersDay(now));
  const [end, setEnd] = useState(opened?.end ?? '');
  const [tried, setTried] = useState(false);

  const reference = referencePrice(typedPriceMinor, offer);
  const priceAfter = typedPriceMinor ?? offer?.priceMinor;
  const promoMinor =
    reference === undefined
      ? undefined
      : percent === null
        ? moneyToMinor(customText)
        : promoPrice(reference, percent);
  const figures =
    reference !== undefined && promoMinor !== undefined
      ? promoFigures(reference, promoMinor)
      : null;
  const window = days === null ? { start, end } : chipDays(days, now);
  const dateIssue = datesProblem(window.start, window.end, algiersDay(now));
  const packsOnly = offer?.sellsUnit === false;
  const ready = figures?.ok === true && dateIssue === null && !packsOnly;

  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: 'Africa/Algiers',
    }).format(new Date(`${day}T12:00:00+01:00`));
  const left = (iso: string) => {
    const t = timeUntil(iso, now);
    return t.days > 0
      ? say(`${t.days} j ${t.hours} h`, `${t.days} ي ${t.hours} سا`, `${t.days} d ${t.hours} h`)
      : say(
          `${t.hours} h ${t.minutes} min`,
          `${t.hours} سا ${t.minutes} د`,
          `${t.hours} h ${t.minutes} min`,
        );
  };
  const durationLabel = (value: number) =>
    value === 7
      ? say('1 semaine', 'أسبوع', '1 week')
      : value === 14
        ? say('2 semaines', 'أسبوعان', '2 weeks')
        : value === 30
          ? say('1 mois', 'شهر', '1 month')
          : say(`${value} jours`, `${value} أيام`, `${value} days`);
  const check = (event: MouseEvent<HTMLButtonElement>) => {
    if (ready) return;
    event.preventDefault();
    setTried(true);
  };

  // A running (or scheduled) promotion, as saved: its real numbers and three actions.
  if (live && !editing && savedReference !== undefined) {
    const saved = promoFigures(savedReference, promotion.priceMinor);
    const longer = extendEnd(promotion, now);
    return (
      <section className="offer-card promo-card" aria-labelledby="promo-card-title">
        <input type="hidden" name="promo" value="yes" />
        <input type="hidden" name="promoPrice" value={(promotion.priceMinor / 100).toFixed(2)} />
        <input type="hidden" name="promoStart" value={algiersDay(promotion.startsAt)} />
        <input type="hidden" name="promoEnd" value={algiersDay(promotion.endsAt)} />
        <header className="offer-card__head">
          <h2 id="promo-card-title">{say('Promotion', 'تخفيض', 'Sale')}</h2>
          <span className="promo-status promo-status--live">
            {phase === 'running'
              ? `${say('En cours · se termine dans', 'جارٍ · ينتهي خلال', 'Running · ends in')} ${left(promotion.endsAt)}`
              : `${say('Programmée · commence dans', 'مبرمج · يبدأ خلال', 'Scheduled · starts in')} ${left(promotion.startsAt)}`}
          </span>
        </header>
        <div className="promo-run">
          <b className="promo-run__cut">−{saved.percent} %</b>
          <p className="promo-run__prices">
            <strong>{money(promotion.priceMinor, locale)}</strong>{' '}
            <s>{money(savedReference, locale)}</s>
          </p>
          <p className="promo-run__until">
            {say('jusqu’au', 'حتى', 'until')} {dayLabel(algiersDay(promotion.endsAt))}{' '}
            {say('à 23 h 59, puis', 'على 23:59، ثم', 'at 23:59, then')}{' '}
            {money(offer?.priceMinor ?? savedReference, locale)}
          </p>
        </div>
        <dl className="promo-stats">
          <div>
            <dt>{say('Stock restant', 'المخزون المتبقي', 'Stock left')}</dt>
            <dd>{offer?.availableQuantity ?? 0}</dd>
          </div>
        </dl>
        <div className="promo-actions">
          {longer && (
            <button
              className="button secondary"
              type="submit"
              name="promoAction"
              value={`extend:${longer}`}
            >
              {say('Prolonger d’une semaine', 'تمديد أسبوعاً', 'Extend by a week')}
            </button>
          )}
          <button className="button secondary" type="button" onClick={() => setEditing(true)}>
            {say('Modifier', 'تعديل', 'Change')}
          </button>
          <button className="button danger" type="submit" name="promoAction" value="stop">
            {say('Arrêter maintenant', 'إيقاف الآن', 'Stop now')}
          </button>
        </div>
        <p className="offer-card__note">
          {say(
            'Arrêter remet le prix normal tout de suite. Changer la remise ou les dates suit la même règle des 5 %.',
            'الإيقاف يعيد السعر العادي فوراً. تغيير التخفيض أو التواريخ يتبع نفس قاعدة 5٪.',
            'Stopping brings the normal price back at once. Changing the cut or the dates follows the same 5 % rule.',
          )}
        </p>
      </section>
    );
  }

  const refusal =
    figures && !figures.ok && promoMinor !== undefined && promoMinor >= 100
      ? say(
          `${money(promoMinor, locale)} n’est pas assez bas : une promo doit être à ${money(figures.maxMinor, locale)} ou moins (au moins 5 % sous ${money(figures.referenceMinor, locale)}).`,
          `${money(promoMinor, locale)} ليس منخفضاً بما يكفي: يجب أن يكون التخفيض ${money(figures.maxMinor, locale)} أو أقل (5٪ على الأقل تحت ${money(figures.referenceMinor, locale)}).`,
          `${money(promoMinor, locale)} is not low enough: a sale must be ${money(figures.maxMinor, locale)} or less (at least 5 % below ${money(figures.referenceMinor, locale)}).`,
        )
      : null;
  const dateMessage =
    dateIssue === 'missing'
      ? say(
          'Choisissez le premier et le dernier jour.',
          'اختر اليوم الأول والأخير.',
          'Choose the first and last day.',
        )
      : dateIssue === 'order'
        ? say(
            'Le dernier jour doit venir après le premier.',
            'يجب أن يأتي اليوم الأخير بعد الأول.',
            'The last day must come after the first.',
          )
        : dateIssue === 'past'
          ? say(
              'Le dernier jour est déjà passé.',
              'اليوم الأخير قد مضى.',
              'The last day has already passed.',
            )
          : dateIssue === 'long'
            ? say(
                'Une promotion dure 90 jours au plus.',
                'يدوم التخفيض 90 يوماً على الأكثر.',
                'A sale lasts 90 days at most.',
              )
            : null;
  const endsIn = window.end ? timeUntil(`${window.end}T23:59:00+01:00`, now).days : null;

  return (
    <section className="offer-card promo-card" aria-labelledby="promo-card-title">
      {live && <input type="hidden" name="promo" value="yes" />}
      {promoMinor !== undefined && (
        <input type="hidden" name="promoPrice" value={(promoMinor / 100).toFixed(2)} />
      )}
      <input type="hidden" name="promoStart" value={window.start} />
      <input type="hidden" name="promoEnd" value={window.end} />
      <header className="offer-card__head">
        <h2 id="promo-card-title">{say('Promotion', 'تخفيض', 'Sale')}</h2>
        <span className="promo-status">
          {live
            ? say('Modification', 'تعديل', 'Editing')
            : say('Aucune en cours', 'لا يوجد تخفيض جارٍ', 'None running')}
        </span>
      </header>
      {packsOnly ? (
        <p className="offer-card__note">
          {say(
            'Vendu en lots seulement : la promotion porte sur le prix à l’unité. Cochez « Vendre aussi à l’unité » plus bas pour en lancer une.',
            'يُباع بالحزم فقط: التخفيض على سعر القطعة. فعّل « البيع أيضًا بالقطعة » أدناه لإطلاقه.',
            'Sold in packs only: a sale applies to the unit price. Tick « Also sell single pieces » below to start one.',
          )}
        </p>
      ) : (
        <div className="promo-card__body">
          <div className="promo-card__choices">
            <div role="group" aria-labelledby="promo-cut-label">
              <span id="promo-cut-label" className="promo-card__label">
                {say('Remise', 'التخفيض', 'Discount')}
              </span>
              <div className="chip-row">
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
                <button
                  type="button"
                  className={`promote__chip promote__chip--other${percent === null ? ' is-on' : ''}`}
                  aria-pressed={percent === null}
                  onClick={() => setPercent(null)}
                >
                  {say('Autre prix…', 'سعر آخر…', 'Other price…')}
                </button>
              </div>
              {percent === null && (
                <div className="field promo-card__custom">
                  <label htmlFor="promoCustom">
                    {say('Prix promo (DA)', 'السعر المخفض (دج)', 'Sale price (DA)')}
                  </label>
                  <input
                    id="promoCustom"
                    type="text"
                    inputMode="decimal"
                    maxLength={11}
                    value={customText}
                    onChange={(event) => setCustomText(event.target.value)}
                    aria-invalid={refusal !== null || (tried && promoMinor === undefined)}
                    aria-describedby="promo-refusal"
                  />
                </div>
              )}
              {(refusal || (tried && promoMinor === undefined)) && (
                <p id="promo-refusal" className="promo-card__refusal" role="alert">
                  {refusal ??
                    say(
                      'Indiquez le prix promo en dinars.',
                      'أدخل السعر المخفض بالدينار.',
                      'Enter the sale price in dinars.',
                    )}
                </p>
              )}
            </div>
            <div role="group" aria-labelledby="promo-days-label">
              <span id="promo-days-label" className="promo-card__label">
                {say('Durée', 'المدة', 'Duration')}
              </span>
              <div className="chip-row">
                {PROMO_DAYS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`promote__chip${days === value ? ' is-on' : ''}`}
                    aria-pressed={days === value}
                    onClick={() => setDays(value)}
                  >
                    {durationLabel(value)}
                  </button>
                ))}
                <button
                  type="button"
                  className={`promote__chip promote__chip--other${days === null ? ' is-on' : ''}`}
                  aria-pressed={days === null}
                  onClick={() => {
                    setStart(window.start);
                    setEnd(window.end);
                    setDays(null);
                  }}
                >
                  {say('Choisir les dates…', 'اختيار التواريخ…', 'Pick dates…')}
                </button>
              </div>
              {days === null && (
                <div className="promo-card__dates">
                  <div className="field">
                    <label htmlFor="promoFrom">
                      {say('Premier jour', 'اليوم الأول', 'First day')}
                    </label>
                    <input
                      id="promoFrom"
                      type="date"
                      value={start}
                      onChange={(event) => setStart(event.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="promoTo">
                      {say('Dernier jour', 'اليوم الأخير', 'Last day')}
                    </label>
                    <input
                      id="promoTo"
                      type="date"
                      value={end}
                      onChange={(event) => setEnd(event.target.value)}
                    />
                  </div>
                </div>
              )}
              {dateIssue === null ? (
                <p className="promo-card__when">
                  {say('Du', 'من', 'From')} {dayLabel(window.start)}
                  {days !== null && ` ${say('(maintenant)', '(الآن)', '(now)')}`}{' '}
                  {say('au', 'إلى', 'to')} {dayLabel(window.end)}{' '}
                  {say('à 23 h 59.', 'على 23:59.', 'at 23:59.')}
                </p>
              ) : (
                (tried || days === null) && (
                  <p className="promo-card__refusal" role="alert">
                    {dateMessage}
                  </p>
                )
              )}
            </div>
            {figures && (
              <dl className="promo-box">
                <div>
                  <dt>{say('Prix de référence', 'السعر المرجعي', 'Reference price')}</dt>
                  <dd>{money(figures.referenceMinor, locale)}</dd>
                </div>
                <div className="promo-box__deal">
                  <dt>{say('Prix promo', 'السعر المخفض', 'Sale price')}</dt>
                  <dd>{money(figures.promoMinor, locale)}</dd>
                </div>
                <div>
                  <dt>{say('Vous touchez en moins', 'تنقص أرباحك', 'You receive less')}</dt>
                  <dd>
                    {money(Math.max(0, figures.cutMinor), locale)}{' '}
                    {say('par pièce', 'للقطعة', 'per piece')}
                  </dd>
                </div>
                {priceAfter !== undefined && (
                  <div>
                    <dt>{say('Après la promo', 'بعد التخفيض', 'After the sale')}</dt>
                    <dd>{money(priceAfter, locale)}</dd>
                  </div>
                )}
              </dl>
            )}
            {figures && (
              <p className="offer-card__note">
                {say(
                  'Une promo doit être au moins 5 % sous le prix de référence : ici',
                  'يجب أن يكون التخفيض 5٪ على الأقل تحت السعر المرجعي: هنا',
                  'A sale must be at least 5 % below the reference price: here',
                )}{' '}
                <strong>
                  {money(figures.maxMinor, locale)} {say('ou moins', 'أو أقل', 'or less')}
                </strong>
                .{' '}
                {say(
                  'Le prix de référence est le plus bas entre le prix actuel et le prix d’avant une hausse des 30 derniers jours.',
                  'السعر المرجعي هو الأدنى بين السعر الحالي والسعر قبل أي رفع خلال آخر 30 يوماً.',
                  'The reference price is the lower of the current price and the price before a raise in the last 30 days.',
                )}
              </p>
            )}
          </div>
          <div className="promo-card__side">
            {figures?.ok && (
              <div className="promo-preview">
                <span className="promo-card__label">
                  {say('Ce que voient les clients', 'ما يراه الزبائن', 'What shoppers see')}
                </span>
                <div className="promote__card">
                  <div className="promote__photo">
                    {product?.imageUrl ? (
                      <Image src={product.imageUrl} alt="" width={240} height={180} />
                    ) : null}
                    <span className="promote__badge">−{figures.percent} %</span>
                  </div>
                  {product?.title && <p>{product.title}</p>}
                  <p>
                    <b>{money(figures.promoMinor, locale)}</b>{' '}
                    <s>{money(figures.referenceMinor, locale)}</s>
                  </p>
                  {endsIn !== null && dateIssue === null && (
                    <small>
                      {say('Se termine dans', 'ينتهي خلال', 'Ends in')} {endsIn}{' '}
                      {say('j', 'ي', 'd')}
                    </small>
                  )}
                </div>
              </div>
            )}
            {live ? (
              <div className="promo-actions">
                <button className="button promote__go" type="submit" onClick={check}>
                  {say('Enregistrer la promotion', 'حفظ التخفيض', 'Save the sale')}
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setEditing(false)}
                >
                  {say('Annuler', 'إلغاء', 'Cancel')}
                </button>
              </div>
            ) : (
              <button
                className="button promote__go"
                type="submit"
                name="promo"
                value="yes"
                onClick={check}
              >
                {say('Lancer la promotion', 'إطلاق التخفيض', 'Start the sale')}
              </button>
            )}
            <p className="offer-card__note">
              {offer && offer.status !== 'APPROVED'
                ? say(
                    'Visible dès que l’offre est en ligne.',
                    'يظهر بمجرد نشر العرض.',
                    'Visible once the offer is live.',
                  )
                : say(
                    'Visible tout de suite sur le site et l’app, dans « Promotions ».',
                    'يظهر فوراً في الموقع والتطبيق، ضمن « العروض ».',
                    'Visible at once on the site and the app, in « Deals ».',
                  )}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
