'use client';
import { useState } from 'react';
import {
  MAX_VARIANTS,
  SINGLE_VARIANT_KINDS,
  VARIANT_COMBINATION_SEPARATOR,
  VARIANT_KIND_LABELS,
} from '@atlas/contracts';
import { lang, type Locale } from '@/lib/i18n';

type Single = (typeof SINGLE_VARIANT_KINDS)[number];

/** Ready-made values per kind (the seller adds their own too). */
const PRESETS: Record<Single, readonly { label: string; dot?: string }[]> = {
  color: [
    { label: 'Noir', dot: '#111111' },
    { label: 'Blanc', dot: '#ffffff' },
    { label: 'Gris', dot: '#8a8f99' },
    { label: 'Beige', dot: '#d9c7a7' },
    { label: 'Marron', dot: '#7a4b2a' },
    { label: 'Rouge', dot: '#d02c2c' },
    { label: 'Rose', dot: '#ec7fb1' },
    { label: 'Orange', dot: '#f08a24' },
    { label: 'Jaune', dot: '#f2c94c' },
    { label: 'Vert', dot: '#2e9e5b' },
    { label: 'Bleu', dot: '#2f6fe0' },
    { label: 'Violet', dot: '#7b4fd1' },
  ],
  size: [
    { label: 'XS' },
    { label: 'S' },
    { label: 'M' },
    { label: 'L' },
    { label: 'XL' },
    { label: 'XXL' },
    { label: '36' },
    { label: '38' },
    { label: '40' },
    { label: '42' },
    { label: '44' },
  ],
  style: [],
};

/** Combined kinds keep this order: colour, then size, then style. */
const ORDER: readonly Single[] = ['color', 'size', 'style'];

/** The stored kind and labels, read back as one or two kinds with their chosen values. */
export function readOptions(kind: string, labels: readonly string[]) {
  const parts = kind
    .split('_')
    .filter((part): part is Single => (SINGLE_VARIANT_KINDS as readonly string[]).includes(part));
  if (parts.length === 2) {
    const first = new Set<string>();
    const second = new Set<string>();
    for (const label of labels) {
      const [a, b] = label.split(VARIANT_COMBINATION_SEPARATOR);
      if (a) first.add(a);
      if (b) second.add(b);
    }
    return [
      { kind: parts[0] as Single, values: [...first] },
      { kind: parts[1] as Single, values: [...second] },
    ];
  }
  return parts.length === 1 ? [{ kind: parts[0] as Single, values: [...labels] }] : [];
}

/** One or two kinds with their values → the stored kind and the list of options. */
export function writeOptions(groups: readonly { kind: Single; values: readonly string[] }[]) {
  const used = groups.filter((group) => group.values.length > 0);
  if (used.length === 0) return { kind: '', labels: [] as string[] };
  const [first, second] = [...used].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  if (!first) return { kind: '', labels: [] as string[] };
  if (!second) return { kind: first.kind, labels: [...first.values] };
  return {
    kind: `${first.kind}_${second.kind}`,
    labels: first.values.flatMap((a) =>
      second.values.map((b) => `${a}${VARIANT_COMBINATION_SEPARATOR}${b}`),
    ),
  };
}

/**
 * Options in a few taps (owner, 2026-12-11): ready-made chips (sizes, colours) or the seller's
 * own values, for one kind or two at once; two kinds make every combination automatically.
 */
export function VariantPicker({
  locale,
  kind,
  labels,
  onChange,
  locked = false,
}: {
  readonly locale: Locale;
  readonly kind: string;
  readonly labels: readonly string[];
  readonly onChange: (kind: string, labels: readonly string[]) => void;
  /** A change of a product already sold: options stay, more can be added. */
  readonly locked?: boolean;
}) {
  const [groups, setGroups] = useState(() => readOptions(kind, labels));
  const [custom, setCustom] = useState<Record<number, string>>({});
  const update = (next: { kind: Single; values: string[] }[]) => {
    setGroups(next);
    const written = writeOptions(next);
    onChange(written.kind, written.labels);
  };
  const toggle = (index: number, value: string) =>
    update(
      groups.map((group, i) =>
        i !== index
          ? group
          : {
              ...group,
              values: group.values.includes(value)
                ? group.values.filter((v) => v !== value)
                : [...group.values, value],
            },
      ),
    );
  const addCustom = (index: number) => {
    const value = (custom[index] ?? '').trim().replace(/[,·]/g, ' ').slice(0, 18);
    if (!value) return;
    const group = groups[index];
    if (group && !group.values.some((v) => v.toLowerCase() === value.toLowerCase()))
      update(groups.map((g, i) => (i === index ? { ...g, values: [...g.values, value] } : g)));
    setCustom((now) => ({ ...now, [index]: '' }));
  };
  const combos = writeOptions(groups).labels;
  const free = ORDER.filter((k) => !groups.some((group) => group.kind === k));
  return (
    <div className="variant-picker">
      {groups.length === 0 && (
        <div className="variant-start">
          {ORDER.map((k) => (
            <button
              key={k}
              type="button"
              className="chip"
              onClick={() => update([{ kind: k, values: [] }])}
            >
              + {VARIANT_KIND_LABELS[k][locale]}
            </button>
          ))}
        </div>
      )}
      {groups.map((group, index) => (
        <fieldset key={group.kind} className="variant-group">
          <legend>
            {VARIANT_KIND_LABELS[group.kind][locale]}
            {!locked && (
              <button
                type="button"
                className="link-button"
                onClick={() => update(groups.filter((_, i) => i !== index))}
              >
                {lang(locale, 'Retirer', 'إزالة', 'Remove')}
              </button>
            )}
          </legend>
          <div className="chips">
            {[
              ...PRESETS[group.kind].map((preset) => preset.label),
              ...group.values.filter(
                (value) => !PRESETS[group.kind].some((preset) => preset.label === value),
              ),
            ].map((value) => {
              const dot = PRESETS[group.kind].find((preset) => preset.label === value)?.dot;
              const on = group.values.includes(value);
              return (
                <button
                  key={value}
                  type="button"
                  className={`chip${on ? ' is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggle(index, value)}
                >
                  {dot && (
                    <span className="chip-dot" style={{ background: dot }} aria-hidden="true" />
                  )}
                  {value}
                  {on && <span aria-hidden="true"> ✓</span>}
                </button>
              );
            })}
          </div>
          <div className="variant-custom">
            <label className="sr-only" htmlFor={`variant-custom-${index}`}>
              {lang(locale, 'Autre valeur', 'قيمة أخرى', 'Other value')}
            </label>
            <input
              id={`variant-custom-${index}`}
              value={custom[index] ?? ''}
              maxLength={18}
              placeholder={lang(
                locale,
                'Autre : ex. Bleu marine',
                'أخرى: مثال أزرق داكن',
                'Other: e.g. Navy',
              )}
              onChange={(event) => setCustom((now) => ({ ...now, [index]: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addCustom(index);
                }
              }}
            />
            <button
              type="button"
              className="button secondary small"
              onClick={() => addCustom(index)}
            >
              {lang(locale, 'Ajouter', 'إضافة', 'Add')}
            </button>
          </div>
        </fieldset>
      ))}
      {groups.length === 1 && free.length > 0 && (
        <div className="variant-start">
          {free.map((k) => (
            <button
              key={k}
              type="button"
              className="chip"
              onClick={() => update([...groups, { kind: k, values: [] }])}
            >
              + {lang(locale, 'Ajouter', 'إضافة', 'Add')}{' '}
              {VARIANT_KIND_LABELS[k][locale].toLowerCase()}
            </button>
          ))}
        </div>
      )}
      {combos.length > 0 && (
        <p className={combos.length > MAX_VARIANTS || combos.length < 2 ? 'field-error' : 'muted'}>
          {combos.length > MAX_VARIANTS
            ? lang(
                locale,
                `${combos.length} options : ${MAX_VARIANTS} au plus. Retirez des valeurs.`,
                `${combos.length} خيارًا: ${MAX_VARIANTS} كحد أقصى. أزل بعض القيم.`,
                `${combos.length} options: ${MAX_VARIANTS} at most. Remove some values.`,
              )
            : combos.length < 2
              ? lang(
                  locale,
                  'Choisissez au moins 2 options (ou retirez ce type).',
                  'اختر خيارين على الأقل (أو أزل هذا النوع).',
                  'Choose at least 2 options (or remove this kind).',
                )
              : lang(
                  locale,
                  `${combos.length} options : ${combos.join(', ')}`,
                  `${combos.length} خيارات: ${combos.join('، ')}`,
                  `${combos.length} options: ${combos.join(', ')}`,
                )}
        </p>
      )}
    </div>
  );
}
