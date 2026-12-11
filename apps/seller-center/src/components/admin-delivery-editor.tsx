'use client';
import { useActionState, useMemo, useState } from 'react';
import { deliveryBulkAction, type DeliveryBulkState } from '@/app/admin/actions';
import { lang, money, type Locale } from '@/lib/i18n';

type Rate = {
  readonly destinationId: string;
  readonly kind: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly shippingFeeMinor: number;
  readonly codCollector: 'SELLER' | 'SELLER_COURIER';
  readonly version: number;
  readonly wilaya?: { readonly code: string; readonly name: string } | undefined;
  readonly useWilayaRate?: boolean | undefined;
  readonly stopDeskFeeMinor?: number | null | undefined;
  readonly deliveryDays?: { readonly min: number; readonly max: number } | null | undefined;
};
/** What staff changed on one place, before « Enregistrer tout ». */
type Edit = { fee?: string; enabled?: boolean; days?: string; useWilayaRate?: boolean };
type Filter = 'all' | 'off' | 'desk' | 'own';
type Change =
  | { readonly invalid: true }
  | {
      readonly destinationId: string;
      readonly version: number;
      readonly enabled: boolean;
      readonly shippingFeeMinor: number;
      readonly codCollector: 'SELLER' | 'SELLER_COURIER';
      readonly useWilayaRate?: boolean;
      readonly deliveryDays?: { readonly min: number; readonly max: number } | null;
    };

const da = (minor: number) => (minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2));
const daysText = (d: Rate['deliveryDays']) =>
  d ? (d.min === d.max ? String(d.min) : `${d.min}-${d.max}`) : '';
/** « 3 » or « 2-4 » days; empty clears; undefined when not readable. */
function parseDays(text: string): { min: number; max: number } | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/.exec(t);
  if (!m) return undefined;
  const min = Number(m[1]);
  const max = Number(m[2] ?? m[1]);
  return min >= 1 && max <= 30 && max >= min ? { min, max } : undefined;
}
/** « 1 238,50 » → 123850; undefined when not a price. */
function parseFee(text: string): number | undefined {
  const t = text.replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}

/**
 * A shop's delivery places for staff (owner, 2026-12-11): one row per wilaya, its communes
 * folded under it, search and filters, several rows changed at once and saved together.
 */
export function AdminDeliveryEditor({
  locale,
  sellerId,
  rates,
}: {
  readonly locale: Locale;
  readonly sellerId: string;
  readonly rates: readonly Rate[];
}) {
  const say = (fr: string, ar: string, en: string) => lang(locale, fr, ar, en);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [bulkFee, setBulkFee] = useState('');
  const [bulkDays, setBulkDays] = useState('');
  const [state, action, pending] = useActionState(
    async (previous: DeliveryBulkState, form: FormData) => {
      const result = await deliveryBulkAction(previous, form);
      if (result.done) setEdits({});
      return result;
    },
    {},
  );

  const groups = useMemo(() => {
    const byCode = new Map<
      string,
      { code: string; name: string; wilaya?: Rate; communes: Rate[] }
    >();
    for (const rate of rates) {
      const code = rate.wilaya?.code ?? rate.name.slice(0, 2);
      const group = byCode.get(code) ?? {
        code,
        name: rate.wilaya?.name ?? rate.name,
        communes: [],
      };
      if (rate.kind === 'WILAYA') group.wilaya = rate;
      else group.communes.push(rate);
      byCode.set(code, group);
    }
    return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [rates]);

  const value = (rate: Rate) => {
    const e = edits[rate.destinationId] ?? {};
    return {
      fee: e.fee ?? da(rate.shippingFeeMinor),
      enabled: e.enabled ?? rate.enabled,
      days: e.days ?? daysText(rate.deliveryDays),
      useWilayaRate: e.useWilayaRate ?? Boolean(rate.useWilayaRate),
    };
  };
  const edit = (id: string, change: Edit) =>
    setEdits((now) => ({ ...now, [id]: { ...now[id], ...change } }));

  const q = query.trim().toLowerCase();
  const visible = groups.filter((g) => {
    const all = [g.wilaya, ...g.communes].filter((r): r is Rate => Boolean(r));
    if (q && !`${g.code} ${g.name}`.toLowerCase().includes(q))
      if (!g.communes.some((c) => c.name.toLowerCase().includes(q))) return false;
    if (filter === 'off') return all.some((r) => !value(r).enabled);
    if (filter === 'desk') return g.wilaya?.stopDeskFeeMinor != null;
    if (filter === 'own') return g.communes.some((c) => !value(c).useWilayaRate);
    return true;
  });

  // Only real changes are sent; each carries the version it was read at.
  const changes = rates.flatMap((rate): Change[] => {
    const e = edits[rate.destinationId];
    if (!e) return [];
    const v = value(rate);
    const fee = parseFee(v.fee);
    const days = parseDays(v.days);
    if (fee === undefined || days === undefined) return [{ invalid: true as const }];
    const same =
      fee === rate.shippingFeeMinor &&
      v.enabled === rate.enabled &&
      v.days === daysText(rate.deliveryDays) &&
      v.useWilayaRate === Boolean(rate.useWilayaRate);
    if (same) return [];
    return [
      {
        destinationId: rate.destinationId,
        version: rate.version,
        enabled: v.enabled,
        shippingFeeMinor: fee,
        codCollector: rate.codCollector,
        ...(rate.kind === 'WILAYA' ? {} : { useWilayaRate: v.useWilayaRate }),
        ...(v.days === daysText(rate.deliveryDays) ? {} : { deliveryDays: days }),
      },
    ];
  });
  const invalid = changes.some((c) => 'invalid' in c);

  const toggle = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const selectedWilayas = groups.filter((g) => g.wilaya && selected.has(g.code));
  const applyBulk = (change: (rate: Rate) => Edit) => {
    setEdits((now) => {
      const next = { ...now };
      for (const g of selectedWilayas)
        if (g.wilaya)
          next[g.wilaya.destinationId] = { ...next[g.wilaya.destinationId], ...change(g.wilaya) };
      return next;
    });
  };
  const filters: [Filter, string][] = [
    ['all', `${say('Toutes', 'الكل', 'All')} · ${groups.length}`],
    ['off', say('Non livrées', 'غير موصَّلة', 'Not delivered')],
    ['desk', say('Avec bureau', 'مع مكتب', 'With office')],
    ['own', say('Communes à prix propre', 'بلديات بسعر خاص', 'Communes with own price')],
  ];

  return (
    <div className="delivery-editor">
      <div className="delivery-editor__tools">
        <label>
          {say('Chercher', 'بحث', 'Search')}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={say('Wilaya ou commune', 'ولاية أو بلدية', 'Province or commune')}
          />
        </label>
        <div className="chip-row" role="group" aria-label={say('Filtrer', 'تصفية', 'Filter')}>
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`chip${filter === id ? ' chip--on' : ''}`}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="delivery-editor__bulk">
        <label className="admin-inline__check">
          <input
            type="checkbox"
            checked={visible.length > 0 && visible.every((g) => selected.has(g.code))}
            onChange={(event) =>
              setSelected(event.target.checked ? new Set(visible.map((g) => g.code)) : new Set())
            }
          />
          {say('Tout sélectionner', 'تحديد الكل', 'Select all')}
        </label>
        <strong>
          {selectedWilayas.length} {say('sélectionnée(s)', 'محددة', 'selected')}
        </strong>
        <label>
          {say('Prix', 'السعر', 'Price')}
          <input
            value={bulkFee}
            onChange={(event) => setBulkFee(event.target.value)}
            inputMode="decimal"
            dir="ltr"
            size={7}
          />{' '}
          DA
        </label>
        <label>
          {say('Délai', 'المدة', 'Delay')}
          <input
            value={bulkDays}
            onChange={(event) => setBulkDays(event.target.value)}
            placeholder="2-4"
            dir="ltr"
            size={4}
          />{' '}
          {say('j', 'يوم', 'd')}
        </label>
        <button
          type="button"
          className="button secondary small"
          disabled={selectedWilayas.length === 0 || (!bulkFee.trim() && !bulkDays.trim())}
          onClick={() =>
            applyBulk(() => ({
              ...(bulkFee.trim() ? { fee: bulkFee.trim() } : {}),
              ...(bulkDays.trim() ? { days: bulkDays.trim() } : {}),
            }))
          }
        >
          {say('Appliquer à la sélection', 'تطبيق على المحدد', 'Apply to selection')}
        </button>
        <button
          type="button"
          className="button secondary small"
          disabled={selectedWilayas.length === 0}
          onClick={() => applyBulk(() => ({ enabled: true }))}
        >
          {say('Livrer', 'توصيل', 'Deliver')}
        </button>
        <button
          type="button"
          className="button secondary small"
          disabled={selectedWilayas.length === 0}
          onClick={() => applyBulk(() => ({ enabled: false }))}
        >
          {say('Ne plus livrer', 'إيقاف التوصيل', 'Stop delivering')}
        </button>
      </div>

      <div className="table-scroll">
        <table className="data-table delivery-editor__table">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{say('Sélection', 'تحديد', 'Selection')}</span>
              </th>
              <th scope="col">{say('Wilaya', 'الولاية', 'Province')}</th>
              <th scope="col">{say('Domicile (DA)', 'المنزل (دج)', 'Home (DA)')}</th>
              <th scope="col">{say('Délai (jours)', 'المدة (أيام)', 'Delay (days)')}</th>
              <th scope="col">{say('Bureau', 'المكتب', 'Office')}</th>
              <th scope="col">{say('Livre ici', 'يوصل هنا', 'Delivers')}</th>
            </tr>
          </thead>
          {visible.map((g) => {
            const w = g.wilaya;
            const v = w ? value(w) : null;
            const isOpen =
              open.has(g.code) ||
              (q !== '' && g.communes.some((c) => c.name.toLowerCase().includes(q)));
            const changed = [w, ...g.communes].some((r) => r && edits[r.destinationId]);
            const communes = q
              ? g.communes.filter(
                  (c) =>
                    c.name.toLowerCase().includes(q) ||
                    `${g.code} ${g.name}`.toLowerCase().includes(q),
                )
              : g.communes;
            return (
              <tbody key={g.code}>
                <tr className={changed ? 'is-changed' : undefined}>
                  <td>
                    {w && (
                      <input
                        type="checkbox"
                        checked={selected.has(g.code)}
                        onChange={() => setSelected((now) => toggle(now, g.code))}
                        aria-label={`${say('Sélectionner', 'تحديد', 'Select')} ${g.name}`}
                      />
                    )}
                  </td>
                  <th scope="row">
                    <button
                      type="button"
                      className="delivery-editor__fold"
                      aria-expanded={isOpen}
                      disabled={g.communes.length === 0}
                      onClick={() => setOpen((now) => toggle(now, g.code))}
                    >
                      <span aria-hidden="true">
                        {g.communes.length ? (isOpen ? '▾' : '▸') : ' '}
                      </span>
                      <strong>
                        {g.code} {g.name}
                      </strong>
                      {g.communes.length > 0 && (
                        <small className="muted">
                          {' '}
                          · {g.communes.length} {say('communes', 'بلديات', 'communes')}
                        </small>
                      )}
                    </button>
                  </th>
                  <td>
                    {w && v && (
                      <input
                        value={v.fee}
                        onChange={(event) => edit(w.destinationId, { fee: event.target.value })}
                        inputMode="decimal"
                        dir="ltr"
                        size={7}
                        aria-invalid={parseFee(v.fee) === undefined}
                        aria-label={`${say('Prix domicile', 'سعر المنزل', 'Home price')} · ${g.name}`}
                      />
                    )}
                  </td>
                  <td>
                    {w && v && (
                      <input
                        value={v.days}
                        onChange={(event) => edit(w.destinationId, { days: event.target.value })}
                        placeholder="2-4"
                        dir="ltr"
                        size={4}
                        aria-invalid={parseDays(v.days) === undefined}
                        aria-label={`${say('Délai', 'المدة', 'Delay')} · ${g.name}`}
                      />
                    )}
                  </td>
                  <td className="muted">
                    {w?.stopDeskFeeMinor != null ? (
                      <bdi>{money(w.stopDeskFeeMinor, locale)}</bdi>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {w && v && (
                      <label className="admin-inline__check">
                        <input
                          type="checkbox"
                          checked={v.enabled}
                          onChange={(event) =>
                            edit(w.destinationId, { enabled: event.target.checked })
                          }
                        />
                        {v.enabled ? say('Oui', 'نعم', 'Yes') : say('Non', 'لا', 'No')}
                      </label>
                    )}
                  </td>
                </tr>
                {isOpen &&
                  communes.map((c) => {
                    const cv = value(c);
                    return (
                      <tr
                        key={c.destinationId}
                        className={`delivery-editor__commune${edits[c.destinationId] ? ' is-changed' : ''}`}
                      >
                        <td />
                        <th scope="row">{c.name}</th>
                        <td>
                          {cv.useWilayaRate ? (
                            <span className="muted">
                              {say('prix wilaya', 'سعر الولاية', 'province price')}
                            </span>
                          ) : (
                            <input
                              value={cv.fee}
                              onChange={(event) =>
                                edit(c.destinationId, { fee: event.target.value })
                              }
                              inputMode="decimal"
                              dir="ltr"
                              size={7}
                              aria-invalid={parseFee(cv.fee) === undefined}
                              aria-label={`${say('Prix', 'السعر', 'Price')} · ${c.name}`}
                            />
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="chip"
                            onClick={() =>
                              edit(c.destinationId, { useWilayaRate: !cv.useWilayaRate })
                            }
                          >
                            {cv.useWilayaRate
                              ? say('Prix propre', 'سعر خاص', 'Own price')
                              : say('Prix wilaya', 'سعر الولاية', 'Province price')}
                          </button>
                        </td>
                        <td />
                        <td>
                          <label className="admin-inline__check">
                            <input
                              type="checkbox"
                              checked={cv.enabled}
                              onChange={(event) =>
                                edit(c.destinationId, { enabled: event.target.checked })
                              }
                            />
                            {cv.enabled ? say('Oui', 'نعم', 'Yes') : say('Non', 'لا', 'No')}
                          </label>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            );
          })}
        </table>
      </div>
      {visible.length === 0 && (
        <p className="panel-empty">{say('Aucun lieu.', 'لا توجد أماكن.', 'No places.')}</p>
      )}

      {(changes.length > 0 || state.error || state.done) && (
        <form action={action} className="save-bar" aria-live="polite">
          <input type="hidden" name="sellerId" value={sellerId} />
          <input type="hidden" name="changes" value={JSON.stringify(changes)} />
          <span>
            {invalid
              ? say(
                  'Un prix ou un délai n’est pas valide (délai : 3 ou 2-4, jusqu’à 30 jours).',
                  'سعر أو مدة غير صالحة (المدة: 3 أو 2-4، حتى 30 يومًا).',
                  'A price or delay is not valid (delay: 3 or 2-4, up to 30 days).',
                )
              : changes.length > 0
                ? `${changes.length} ${say('changement(s) non enregistré(s)', 'تغيير غير محفوظ', 'unsaved change(s)')}${
                    state.error && !pending
                      ? ` · ${say(
                          'l’enregistrement a échoué (droits, boutique suspendue ou modifiée entre-temps).',
                          'فشل الحفظ (الصلاحيات، متجر معلّق أو عُدّل في الأثناء).',
                          'saving failed (rights, suspended shop or changed meanwhile).',
                        )}`
                      : ''
                  }`
                : state.done
                  ? `${state.saved ?? 0} ${say('enregistré(s)', 'محفوظ', 'saved')}`
                  : `${state.failed ?? 0} ${say(
                      'non enregistré(s) : la boutique les a changés entre-temps, rechargez.',
                      'لم تُحفظ: غيّرها المتجر في الأثناء، أعد التحميل.',
                      'not saved: the shop changed them meanwhile, reload.',
                    )}`}
          </span>
          {changes.length > 0 && (
            <>
              <button type="button" className="button secondary small" onClick={() => setEdits({})}>
                {say('Annuler', 'إلغاء', 'Undo')}
              </button>
              <button className="button small" type="submit" disabled={pending || invalid}>
                {say('Enregistrer tout', 'حفظ الكل', 'Save all')}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
