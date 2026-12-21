'use client';
import { SaveButton } from '@/components/save-button';
import { useActionState } from 'react';
import {
  adminCouponAction,
  adminPhonesAction,
  adminHolidayAction,
  adminLegalAction,
  adminWhatsappAction,
} from '@/app/admin/actions';
import { shopPhoneLocal } from '@atlas/contracts';
import { intlLocale, lang, type Locale } from '@/lib/i18n';
import { Saved } from './admin-forms';
import { LegalFields } from './legal-fields';
import type { LegalDraft } from '@/lib/legal';

/* What a shop edits itself, edited by staff on the shop's admin page (owner, 2026-12-11). */

const local = (number: string) =>
  `0${number.slice(3)}`.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
const day = (date: Date) => date.toISOString().slice(0, 10);

export function AdminWhatsappForm({
  locale,
  sellerId,
  whatsapp,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly whatsapp: string | null | undefined;
}) {
  const [state, action, pending] = useActionState(adminWhatsappAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="sellerId" value={sellerId} />
      <input
        name="phone"
        type="tel"
        dir="ltr"
        maxLength={20}
        placeholder="0555 12 34 56"
        defaultValue={whatsapp ? local(whatsapp) : ''}
        aria-label={say('Numéro WhatsApp', 'رقم واتساب', 'WhatsApp number')}
      />
      <SaveButton
        className="button secondary small"
        locale={locale}
        pending={pending}
        result={state}
        ok={!!state.done && !state.error}
      >
        {say('Enregistrer', 'حفظ', 'Save')}
      </SaveButton>
      {whatsapp && (
        <button
          className="button secondary small"
          type="submit"
          name="remove"
          value="1"
          disabled={pending}
        >
          {say('Retirer', 'إزالة', 'Remove')}
        </button>
      )}
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function AdminHolidayForm({
  locale,
  sellerId,
  holidayUntil,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly holidayUntil: string | null | undefined;
}) {
  const [state, action, pending] = useActionState(adminHolidayAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const now = Date.now();
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="sellerId" value={sellerId} />
      {holidayUntil ? (
        <>
          <span>
            {say('En congé jusqu’au', 'في عطلة حتى', 'On holiday until')}{' '}
            <strong>
              {new Date(holidayUntil).toLocaleDateString(intlLocale(locale), {
                dateStyle: 'long',
                timeZone: 'Africa/Algiers',
              })}
            </strong>
          </span>
          <button
            className="button secondary small"
            type="submit"
            name="reopen"
            value="1"
            disabled={pending}
          >
            {say('Rouvrir maintenant', 'إعادة الفتح الآن', 'Reopen now')}
          </button>
        </>
      ) : (
        <>
          <label>
            {say('Fermée jusqu’au', 'مغلق حتى', 'Closed until')}{' '}
            <input
              name="until"
              type="date"
              min={day(new Date(now + 86_400_000))}
              max={day(new Date(now + 59 * 86_400_000))}
              required
            />
          </label>
          <button className="button secondary small" type="submit" disabled={pending}>
            {say('Mettre en congé', 'تفعيل العطلة', 'Start holiday')}
          </button>
        </>
      )}
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function AdminLegalForm({
  locale,
  sellerId,
  legal,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly legal: LegalDraft | null;
}) {
  const [state, action, pending] = useActionState(adminLegalAction, {});
  return (
    <form action={action} className="legal-form">
      <input type="hidden" name="sellerId" value={sellerId} />
      <LegalFields locale={locale} prefix="admin" values={legal} />
      <SaveButton
        className="button secondary small"
        locale={locale}
        pending={pending}
        result={state}
        ok={!!state.done && !state.error}
      >
        {lang(locale, 'Enregistrer', 'حفظ', 'Save')}
      </SaveButton>
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function AdminCouponForm({
  locale,
  sellerId,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
}) {
  const [state, action, pending] = useActionState(adminCouponAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="admin-coupon-form">
      <input type="hidden" name="sellerId" value={sellerId} />
      <fieldset>
        <legend>{say('Type', 'النوع', 'Kind')}</legend>
        <label>
          <input type="radio" name="mode" value="automatic" defaultChecked />{' '}
          {say('Automatique (sans code)', 'تلقائي (بدون رمز)', 'Automatic (no code)')}
        </label>
        <label>
          <input type="radio" name="mode" value="code" />{' '}
          {say('Code à partager', 'رمز للمشاركة', 'Code to share')}
        </label>
      </fieldset>
      <label>
        {say('Code (si code)', 'الرمز (إن وُجد)', 'Code (if code)')}
        <input name="code" maxLength={32} dir="ltr" autoCapitalize="characters" />
      </label>
      <label>
        {say('Réduction (%)', 'التخفيض (%)', 'Discount (%)')}
        <input name="percentOff" type="number" min={1} max={90} required />
      </label>
      <label>
        {say('Dès (DA, facultatif)', 'ابتداءً من (دج، اختياري)', 'From (DA, optional)')}
        <input name="min" inputMode="decimal" dir="ltr" />
      </label>
      <label>
        {say('Utilisations max (facultatif)', 'أقصى استعمال (اختياري)', 'Max uses (optional)')}
        <input name="maxUses" type="number" min={1} />
      </label>
      <label>
        {say('Fin (facultatif)', 'النهاية (اختياري)', 'Ends (optional)')}
        <input name="endsAt" type="date" />
      </label>
      <button className="button small" type="submit" disabled={pending}>
        {say('Créer la promotion', 'إنشاء العرض', 'Create the discount')}
      </button>
      <Saved state={state} locale={locale} />
    </form>
  );
}

export function AdminPhonesForm({
  locale,
  sellerId,
  phones,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly phones: { readonly phone1: string | null; readonly phone2: string | null } | undefined;
}) {
  const [state, action, pending] = useActionState(adminPhonesAction, {});
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  return (
    <form action={action} className="admin-inline">
      <input type="hidden" name="sellerId" value={sellerId} />
      <input
        name="phone1"
        type="tel"
        dir="ltr"
        maxLength={20}
        required
        placeholder="0555 12 34 56"
        defaultValue={phones?.phone1 ? shopPhoneLocal(phones.phone1) : ''}
        aria-label={say('Téléphone 1', 'الهاتف 1', 'Phone 1')}
      />
      <input
        name="phone2"
        type="tel"
        dir="ltr"
        maxLength={20}
        placeholder={say('Téléphone 2 (facultatif)', 'الهاتف 2 (اختياري)', 'Phone 2 (optional)')}
        defaultValue={phones?.phone2 ? shopPhoneLocal(phones.phone2) : ''}
        aria-label={say('Téléphone 2', 'الهاتف 2', 'Phone 2')}
      />
      <SaveButton
        className="button secondary small"
        locale={locale}
        pending={pending}
        result={state}
        ok={!!state.done && !state.error}
      >
        {say('Enregistrer', 'حفظ', 'Save')}
      </SaveButton>
      <Saved state={state} locale={locale} />
    </form>
  );
}
