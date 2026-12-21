'use client';

import type { ContentKind, ContentReason } from '@atlas/contracts';
import { DotsThree } from '@phosphor-icons/react';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import {
  blockAction,
  reportAction,
  unblockAction,
  type ModerationResult,
} from '@/app/moderation/actions';
import { lang, localizedHref, type Locale } from '@/lib/i18n';
import { useHidden } from './hidden-context';

const REASONS: readonly [ContentReason, string, string, string][] = [
  [
    'OFFENSIVE',
    'Insultant, haineux ou choquant',
    'مسيء أو يحض على الكراهية أو صادم',
    'Insulting, hateful or shocking',
  ],
  ['FAKE', 'Faux avis ou publicité', 'تقييم مزيف أو إعلان', 'Fake review or advertising'],
  [
    'PRIVATE_INFO',
    'Numéro, adresse ou autre info privée',
    'رقم أو عنوان أو معلومة خاصة',
    'Phone number, address or other private info',
  ],
  ['SCAM', 'Arnaque ou demande de paiement', 'احتيال أو طلب دفع', 'Scam or payment request'],
  ['OTHER', 'Autre', 'أخرى', 'Other'],
];

const errorText = (locale: Locale, result: ModerationResult) =>
  result.ok
    ? ''
    : result.error === 'auth'
      ? lang(
          locale,
          'Reconnectez-vous puis réessayez.',
          'سجّل الدخول مجددًا ثم أعد المحاولة.',
          'Sign in again, then retry.',
        )
      : lang(
          locale,
          'Envoi impossible pour le moment. Réessayez.',
          'تعذّر الإرسال حاليًا. أعد المحاولة.',
          'Could not send right now. Try again.',
        );

/** Items reported from this tab: their note thanks the customer and says what happens next. */
const justReported = new Set<string>();

/** A modal dialog (native <dialog>, Escape closes it, focus stays inside). */
function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="moderation-dialog" aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

function ReportForm({
  kind,
  targetId,
  locale,
  onDone,
}: {
  readonly kind: ContentKind;
  readonly targetId: string;
  readonly locale: Locale;
  readonly onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ModerationResult | null>(null);
  if (result?.ok)
    return (
      <div className="moderation-form">
        <p role="status">
          {lang(
            locale,
            'Merci. L’équipe Atlas DZ vérifie sous 24 h. Suivez la décision dans Compte › Bloqués et masqués.',
            'شكرًا. يراجع فريق Atlas DZ البلاغ خلال 24 ساعة. تابع القرار في الحساب › المحظورون والمخفيون.',
            'Thank you. The Atlas DZ team checks within 24 hours. Follow the decision in Account › Blocked and hidden.',
          )}
        </p>
        <button type="button" className="button button--primary" onClick={onDone}>
          OK
        </button>
      </div>
    );
  return (
    <form
      className="moderation-form"
      action={(form) =>
        start(async () => {
          const details = String(form.get('details') ?? '').trim();
          const result = await reportAction({
            kind,
            targetId,
            reason: String(form.get('reason') ?? 'OTHER'),
            ...(details ? { details } : {}),
          });
          // The page refreshes and hides the item (and this dialog): its note takes over.
          if (result.ok) justReported.add(targetId);
          setResult(result);
        })
      }
    >
      <fieldset>
        <legend>{lang(locale, 'Qu’est-ce qui ne va pas ?', 'ما المشكلة؟', 'What’s wrong?')}</legend>
        {REASONS.map(([value, fr, ar, en], index) => (
          <label key={value} className="moderation-reason">
            <input type="radio" name="reason" value={value} defaultChecked={index === 0} />
            {lang(locale, fr, ar, en)}
          </label>
        ))}
      </fieldset>
      <label className="moderation-details">
        {lang(locale, 'Précisez (facultatif)', 'وضّح (اختياري)', 'Details (optional)')}
        <textarea name="details" rows={3} maxLength={500} />
      </label>
      <p className="moderation-note">
        {lang(
          locale,
          'Le contenu disparaît tout de suite pour vous. L’équipe Atlas DZ le vérifie sous 24 h et le retire pour tous s’il enfreint les règles.',
          'يختفي المحتوى عنك فورًا. يراجعه فريق Atlas DZ خلال 24 ساعة ويحذفه للجميع إذا خالف القواعد.',
          'It disappears for you at once. The Atlas DZ team checks it within 24 hours and removes it for everyone if it breaks the rules.',
        )}
      </p>
      {result && !result.ok ? <p role="alert">{errorText(locale, result)}</p> : null}
      <div className="moderation-actions">
        <button type="button" className="button button--secondary" onClick={onDone}>
          {lang(locale, 'Annuler', 'إلغاء', 'Cancel')}
        </button>
        <button type="submit" className="button button--primary" disabled={pending}>
          {lang(locale, 'Envoyer le signalement', 'إرسال البلاغ', 'Send report')}
        </button>
      </div>
    </form>
  );
}

/** Confirms blocking a shop; optionally reports it too. */
export function BlockShopButton({
  sellerId,
  name,
  locale,
}: {
  readonly sellerId: string;
  readonly name: string;
  readonly locale: Locale;
}) {
  const hidden = useHidden();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  if (!hidden.signedIn)
    return (
      <Link className="button button--secondary" href={localizedHref('/login', locale)}>
        {lang(locale, 'Bloquer cette boutique', 'حظر هذا المتجر', 'Block this shop')}
      </Link>
    );
  return (
    <>
      <button type="button" className="button button--secondary" onClick={() => setOpen(true)}>
        {lang(locale, 'Bloquer cette boutique', 'حظر هذا المتجر', 'Block this shop')}
      </button>
      <BlockDialog
        open={open}
        onClose={() => setOpen(false)}
        name={name}
        locale={locale}
        pending={pending}
        error={error}
        onConfirm={(alsoReport) =>
          start(async () => {
            if (alsoReport)
              await reportAction({ kind: 'SELLER', targetId: sellerId, reason: 'SCAM' });
            const result = await blockAction({ kind: 'SELLER', targetId: sellerId });
            if (result.ok) setOpen(false);
            else setError(errorText(locale, result));
          })
        }
      />
    </>
  );
}

function BlockDialog({
  open,
  onClose,
  name,
  locale,
  pending,
  error,
  onConfirm,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly name: string;
  readonly locale: Locale;
  readonly pending: boolean;
  readonly error: string;
  readonly onConfirm: (alsoReport: boolean) => void;
}) {
  const [alsoReport, setAlsoReport] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={lang(locale, `Bloquer ${name} ?`, `حظر ${name}؟`, `Block ${name}?`)}
    >
      <ul className="moderation-list">
        <li>
          {lang(
            locale,
            'Ses produits, offres et réponses n’apparaîtront plus pour vous.',
            'لن تظهر لك منتجاته وعروضه وإجاباته بعد الآن.',
            'Its products, offers and answers will no longer appear for you.',
          )}
        </li>
        <li>
          {lang(
            locale,
            'Vos commandes en cours avec elle continuent normalement.',
            'طلباتك الجارية معه تستمر بشكل عادي.',
            'Your orders in progress with it continue as usual.',
          )}
        </li>
        <li>
          {lang(
            locale,
            'Elle n’est pas prévenue. Vous pouvez la débloquer dans Compte › Bloqués et masqués.',
            'لن يتم إعلامه. يمكنك إلغاء الحظر في الحساب › المحظورون والمخفيون.',
            'It is not told. You can unblock it in Account › Blocked and hidden.',
          )}
        </li>
      </ul>
      <label className="moderation-check">
        <input
          type="checkbox"
          checked={alsoReport}
          onChange={(e) => setAlsoReport(e.target.checked)}
        />
        {lang(
          locale,
          'Signaler aussi cette boutique à l’équipe',
          'الإبلاغ عن هذا المتجر للفريق أيضًا',
          'Also report this shop to the team',
        )}
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <div className="moderation-actions">
        <button type="button" className="button button--secondary" onClick={onClose}>
          {lang(locale, 'Annuler', 'إلغاء', 'Cancel')}
        </button>
        <button
          type="button"
          className="button moderation-danger"
          disabled={pending}
          onClick={() => onConfirm(alsoReport)}
        >
          {lang(locale, 'Bloquer', 'حظر', 'Block')}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * "⋯" on a review, a question or a seller's answer: report it, hide its author (who stays
 * anonymous) or, for an answer, block the shop. Signed-out visitors are sent to sign in.
 */
export function ContentMenu({
  kind,
  targetId,
  seller,
  locale,
}: {
  readonly kind: 'REVIEW' | 'QUESTION' | 'ANSWER';
  readonly targetId: string;
  readonly seller?: { readonly id: string; readonly name: string };
  readonly locale: Locale;
}) {
  const hidden = useHidden();
  const [step, setStep] = useState<'closed' | 'menu' | 'report' | 'block'>('closed');
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== 'menu') return;
    const away = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) setStep('closed');
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setStep('closed');
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [step]);
  const label = lang(locale, 'Plus d’options', 'خيارات أخرى', 'More options');
  if (!hidden.signedIn)
    return (
      <Link
        className="content-menu__button"
        href={localizedHref('/login', locale)}
        aria-label={label}
      >
        <DotsThree size={22} weight="bold" aria-hidden="true" />
      </Link>
    );
  const reportLabel =
    kind === 'REVIEW'
      ? lang(locale, 'Signaler cet avis', 'الإبلاغ عن هذا التقييم', 'Report this review')
      : kind === 'QUESTION'
        ? lang(locale, 'Signaler cette question', 'الإبلاغ عن هذا السؤال', 'Report this question')
        : lang(locale, 'Signaler cette réponse', 'الإبلاغ عن هذه الإجابة', 'Report this answer');
  return (
    <div className="content-menu" ref={menu}>
      <button
        type="button"
        className="content-menu__button"
        aria-label={label}
        aria-expanded={step === 'menu'}
        aria-haspopup="menu"
        onClick={() => setStep(step === 'menu' ? 'closed' : 'menu')}
      >
        <DotsThree size={22} weight="bold" aria-hidden="true" />
      </button>
      {step === 'menu' ? (
        <div className="content-menu__popover" role="menu">
          <button type="button" role="menuitem" onClick={() => setStep('report')}>
            {reportLabel}
          </button>
          {kind === 'ANSWER' && seller ? (
            <button type="button" role="menuitem" onClick={() => setStep('block')}>
              {lang(locale, 'Bloquer cette boutique', 'حظر هذا المتجر', 'Block this shop')}
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await blockAction({
                    kind: kind === 'REVIEW' ? 'REVIEW_AUTHOR' : 'QUESTION_AUTHOR',
                    targetId,
                  });
                  setError(errorText(locale, result));
                  setStep('closed');
                })
              }
            >
              {kind === 'REVIEW'
                ? lang(
                    locale,
                    'Ne plus voir les avis de cette personne',
                    'عدم عرض تقييمات هذا الشخص',
                    'Stop seeing this person’s reviews',
                  )
                : lang(
                    locale,
                    'Ne plus voir les questions de cette personne',
                    'عدم عرض أسئلة هذا الشخص',
                    'Stop seeing this person’s questions',
                  )}
              <small>
                {lang(
                  locale,
                  'Son nom reste caché ; elle n’est pas prévenue.',
                  'يبقى اسمه مخفيًا ولن يتم إعلامه.',
                  'Their name stays hidden; they are not told.',
                )}
              </small>
            </button>
          )}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="content-menu__error">
          {error}
        </p>
      ) : null}
      <Dialog open={step === 'report'} onClose={() => setStep('closed')} title={reportLabel}>
        {step === 'report' ? (
          <ReportForm
            kind={kind}
            targetId={targetId}
            locale={locale}
            onDone={() => setStep('closed')}
          />
        ) : null}
      </Dialog>
      {seller ? (
        <BlockDialog
          open={step === 'block'}
          onClose={() => setStep('closed')}
          name={seller.name}
          locale={locale}
          pending={pending}
          error={error}
          onConfirm={(alsoReport) =>
            start(async () => {
              if (alsoReport)
                await reportAction({ kind: 'SELLER', targetId: seller.id, reason: 'SCAM' });
              const result = await blockAction({ kind: 'SELLER', targetId: seller.id });
              if (result.ok) setStep('closed');
              else setError(errorText(locale, result));
            })
          }
        />
      ) : null}
    </div>
  );
}

/** A review, question or answer this customer reported or hid: a short note, revealable. */
export function HiddenItem({
  kind,
  id,
  locale,
  children,
}: {
  readonly kind: 'REVIEW' | 'QUESTION' | 'ANSWER';
  readonly id: string;
  readonly locale: Locale;
  readonly children: ReactNode;
}) {
  const hidden = useHidden();
  const [shown, setShown] = useState(false);
  if (!hidden.isHidden(kind, id) || shown) return <>{children}</>;
  const fresh = justReported.has(id);
  return (
    <div className="hidden-item" role={fresh ? 'status' : undefined}>
      <p>
        {fresh
          ? lang(
              locale,
              'Merci. Signalé et masqué pour vous ; l’équipe Atlas DZ vérifie sous 24 h. Suivez la décision dans Compte › Bloqués et masqués.',
              'شكرًا. تم الإبلاغ والإخفاء عنك؛ يراجع فريق Atlas DZ البلاغ خلال 24 ساعة. تابع القرار في الحساب › المحظورون والمخفيون.',
              'Thank you. Reported and hidden for you; the Atlas DZ team checks within 24 hours. Follow the decision in Account › Blocked and hidden.',
            )
          : lang(
              locale,
              'Contenu signalé et masqué pour vous.',
              'محتوى مُبلَّغ عنه ومخفي عنك.',
              'Reported and hidden for you.',
            )}
      </p>
      <button type="button" onClick={() => setShown(true)}>
        {lang(locale, 'Afficher', 'عرض', 'Show')}
      </button>
    </div>
  );
}

/** On a shop's page: block it, or, once blocked, say so and offer to unblock. */
export function StoreBlock({
  sellerId,
  name,
  locale,
}: {
  readonly sellerId: string;
  readonly name: string;
  readonly locale: Locale;
}) {
  const hidden = useHidden();
  const [pending, start] = useTransition();
  const entry = hidden.data?.sellers.find((shop) => shop.sellerId === sellerId);
  if (!entry)
    return (
      <details className="store-safety">
        <summary>{lang(locale, 'Options de la boutique', 'خيارات المتجر', 'Shop options')}</summary>
        <BlockShopButton sellerId={sellerId} name={name} locale={locale} />
      </details>
    );
  return (
    <div className="store-blocked" role="status">
      <p>
        {lang(
          locale,
          'Vous avez bloqué cette boutique.',
          'لقد حظرت هذا المتجر.',
          'You blocked this shop.',
        )}
      </p>
      <button
        type="button"
        className="button button--secondary"
        disabled={pending}
        onClick={() => start(async () => void (await unblockAction(entry.blockId)))}
      >
        {lang(locale, 'Débloquer', 'إلغاء الحظر', 'Unblock')}
      </button>
    </div>
  );
}

/** Unblock a shop or show a hidden author again (Account › Blocked and hidden). */
export function UnblockButton({
  blockId,
  locale,
  reshow = false,
}: {
  readonly blockId: string;
  readonly locale: Locale;
  readonly reshow?: boolean;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="button button--secondary"
      disabled={pending}
      onClick={() => start(async () => void (await unblockAction(blockId)))}
    >
      {reshow
        ? lang(locale, 'Réafficher', 'إعادة العرض', 'Show again')
        : lang(locale, 'Débloquer', 'إلغاء الحظر', 'Unblock')}
    </button>
  );
}
