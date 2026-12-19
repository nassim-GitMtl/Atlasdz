'use client';
import { MapPin } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { rememberCommune, type SavedCommune } from '@/lib/commune-cookie';
import { contentLocale, type Locale } from '@/lib/i18n';

type Place = {
  id: string;
  name: { fr: string; ar: string };
  wilaya: { id: string; code: string; name: { fr: string; ar: string } } | null;
};
const copy = {
  fr: {
    to: 'Livrer à',
    choose: 'Choisir ma commune',
    title: 'Où livrer ?',
    hint: 'Vos frais de livraison s’affichent ensuite sur chaque produit et au panier.',
    wilaya: 'Wilaya',
    commune: 'Commune',
    pick: 'Choisir',
    loading: 'Chargement…',
    error: 'Indisponible pour le moment.',
    close: 'Fermer',
    sheetTitle: 'Où livrer vos commandes ?',
    sheetHint: 'Vos prix de livraison, les boutiques et les offres près de chez vous.',
    save: 'Enregistrer',
    later: 'Plus tard',
  },
  en: {
    to: 'Deliver to',
    choose: 'Choose my commune',
    title: 'Where to deliver?',
    hint: 'Your delivery prices then show on every product and in the cart.',
    wilaya: 'Wilaya',
    commune: 'Commune',
    pick: 'Choose',
    loading: 'Loading…',
    error: 'Not available right now.',
    close: 'Close',
    sheetTitle: 'Where should we deliver?',
    sheetHint: 'Your delivery prices, and the shops and offers near you.',
    save: 'Save',
    later: 'Later',
  },
  ar: {
    to: 'التوصيل إلى',
    choose: 'اختر بلديتي',
    title: 'أين نوصل؟',
    hint: 'تظهر بعدها رسوم التوصيل على كل منتج وفي السلة.',
    wilaya: 'الولاية',
    commune: 'البلدية',
    pick: 'اختر',
    loading: 'جارٍ التحميل…',
    error: 'غير متاح حاليًا.',
    close: 'إغلاق',
    sheetTitle: 'أين نوصل طلباتك؟',
    sheetHint: 'أسعار التوصيل، والمتاجر والعروض القريبة منك.',
    save: 'حفظ',
    later: 'لاحقًا',
  },
} as const;

/** The register writes French names in capitals: « MOSTAGANEM » reads « Mostaganem ». */
const pretty = (name: string) =>
  name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(
          /(^|[\s'’-])(\p{L})/gu,
          (_, sep: string, letter: string) => sep + letter.toUpperCase(),
        )
    : name;

/**
 * Header: the shopper's commune, chosen once (kept in a cookie), so delivery prices show on
 * products and the checkout starts filled in.
 */
export function DeliverTo({
  locale,
  saved,
  fromAccount = false,
}: {
  readonly locale: Locale;
  readonly saved: SavedCommune | null;
  /** `saved` came from the account, not this browser: written into the cookie once shown. */
  readonly fromAccount?: boolean;
}) {
  const t = copy[locale];
  const savedId = saved?.id;
  const savedName = saved?.name;
  useEffect(() => {
    if (fromAccount && savedId && savedName) rememberCommune(savedId, savedName, true);
  }, [fromAccount, savedId, savedName]);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<Place[] | 'loading' | 'error' | null>(null);
  const [wilaya, setWilaya] = useState('');
  const show = () => {
    setOpen(!open);
    if (places !== null && places !== 'error') return;
    setPlaces('loading');
    fetch('/delivery-destinations')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('places'))))
      .then((data: { items: Place[] }) => {
        const real = data.items.filter((p) => p.wilaya);
        setPlaces(real);
        const current = real.find((p) => p.id === saved?.id);
        if (current?.wilaya) setWilaya(current.wilaya.id);
      })
      .catch(() => setPlaces('error'));
  };
  const wilayas = Array.isArray(places)
    ? [...new Map(places.map((p) => [p.wilaya?.id, p.wilaya] as const)).values()].flatMap((w) =>
        w ? [w] : [],
      )
    : [];
  const communes = Array.isArray(places) ? places.filter((p) => p.wilaya?.id === wilaya) : [];
  return (
    <div className="deliver-to">
      <button
        type="button"
        className="deliver-to__button"
        aria-expanded={open}
        aria-controls="deliver-to-panel"
        onClick={show}
      >
        <MapPin aria-hidden="true" size={18} weight={saved ? 'fill' : 'regular'} />
        <span>
          {saved ? (
            <>
              <small>{t.to}</small> <strong>{pretty(saved.name)}</strong>
            </>
          ) : (
            t.choose
          )}
        </span>
      </button>
      {open && (
        <div id="deliver-to-panel" className="deliver-to__panel" role="group" aria-label={t.title}>
          <strong>{t.title}</strong>
          <p>{t.hint}</p>
          {places === 'loading' || places === null ? (
            <p role="status">{t.loading}</p>
          ) : places === 'error' ? (
            <p role="alert">{t.error}</p>
          ) : (
            <>
              <label>
                {t.wilaya}
                <select value={wilaya} onChange={(e) => setWilaya(e.target.value)}>
                  <option value="">{t.pick}</option>
                  {wilayas.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name[contentLocale(locale)]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.commune}
                <select
                  value={communes.some((p) => p.id === saved?.id) ? saved?.id : ''}
                  disabled={!wilaya}
                  onChange={(e) => {
                    const chosen = communes.find((p) => p.id === e.target.value);
                    if (!chosen) return;
                    rememberCommune(chosen.id, chosen.name[contentLocale(locale)]);
                    setOpen(false);
                    router.refresh();
                  }}
                >
                  <option value="">{t.pick}</option>
                  {communes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name[contentLocale(locale)]}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button type="button" className="deliver-to__close" onClick={() => setOpen(false)}>
            {t.close}
          </button>
        </div>
      )}
    </div>
  );
}

/** Shown at most twice (« Plus tard » once), once per visit: the number of times it was shown. */
const ASKED = 'atlas_commune_asked';
const SHOWN = 'atlas_commune_sheet';

/**
 * First visit without a commune on this browser or the account (owner, 2026-12-19): a bottom
 * sheet asks for it once, so prices, checkout and « Près de chez vous » follow. « Plus tard »
 * brings it back once at the next visit, then never.
 */
export function CommuneSheet({ locale }: { readonly locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<Place[] | 'loading' | 'error'>('loading');
  const [wilaya, setWilaya] = useState('');
  const [commune, setCommune] = useState('');
  useEffect(() => {
    try {
      const asked = Number(localStorage.getItem(ASKED) ?? '0');
      if (asked >= 2 || sessionStorage.getItem(SHOWN)) return;
      sessionStorage.setItem(SHOWN, '1');
      localStorage.setItem(ASKED, String(asked + 1));
    } catch {
      return;
    }
    setOpen(true);
    fetch('/delivery-destinations')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('places'))))
      .then((data: { items: Place[] }) => setPlaces(data.items.filter((p) => p.wilaya)))
      .catch(() => setPlaces('error'));
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  const wilayas = Array.isArray(places)
    ? [...new Map(places.map((p) => [p.wilaya?.id, p.wilaya] as const)).values()].flatMap((w) =>
        w ? [w] : [],
      )
    : [];
  const communes = Array.isArray(places) ? places.filter((p) => p.wilaya?.id === wilaya) : [];
  const save = () => {
    const chosen = communes.find((p) => p.id === commune);
    if (!chosen) return;
    rememberCommune(chosen.id, chosen.name[contentLocale(locale)]);
    try {
      localStorage.setItem(ASKED, '2');
    } catch {
      // Private browsing: the cookie still holds the commune.
    }
    setOpen(false);
    router.refresh();
  };
  return (
    <div className="commune-sheet" role="presentation" onClick={() => setOpen(false)}>
      <div
        className="commune-sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="commune-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="commune-sheet-title">
          <MapPin aria-hidden="true" size={22} weight="fill" /> {t.sheetTitle}
        </h2>
        <p>{t.sheetHint}</p>
        {places === 'loading' ? (
          <p role="status">{t.loading}</p>
        ) : places === 'error' ? (
          <p role="alert">{t.error}</p>
        ) : (
          <>
            <label>
              {t.wilaya}
              <select
                value={wilaya}
                onChange={(e) => {
                  setWilaya(e.target.value);
                  setCommune('');
                }}
              >
                <option value="">{t.pick}</option>
                {wilayas.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name[contentLocale(locale)]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.commune}
              <select
                value={commune}
                disabled={!wilaya}
                onChange={(e) => setCommune(e.target.value)}
              >
                <option value="">{t.pick}</option>
                {communes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name[contentLocale(locale)]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <button type="button" className="button" disabled={!commune} onClick={save}>
          {t.save}
        </button>
        <button type="button" className="commune-sheet__later" onClick={() => setOpen(false)}>
          {t.later}
        </button>
      </div>
    </div>
  );
}
