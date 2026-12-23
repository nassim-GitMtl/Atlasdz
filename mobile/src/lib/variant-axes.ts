/**
 * Colour and size pickers (owner, 2026-12-23, mockup fe55a94c approved): a « Couleur · Taille »
 * option list becomes one row per axis, colours as swatches, sizes in shop order, as on the big
 * shops. Shops still type « Couleur · Taille »; nothing changes on their side.
 * The website has the same file (apps/customer-web/src/lib/variant-axes.ts): keep both alike.
 */
export type AxisKind = 'color' | 'size' | 'style';
export type Axis = { readonly kind: AxisKind; readonly values: readonly string[] };
export type VariantSplit = {
  readonly axes: readonly Axis[];
  /** The values of one option, one per axis. */
  readonly valuesOf: (id: string) => readonly string[];
  /** The option with exactly these values, if the shop made it. */
  readonly find: (values: readonly string[]) => string | undefined;
};
type Variant = { readonly id: string; readonly label: string };

const SEPARATOR = ' · ';
const KIND_AXES: Record<string, readonly AxisKind[]> = {
  color: ['color'],
  size: ['size'],
  style: ['style'],
  color_size: ['color', 'size'],
  color_style: ['color', 'style'],
  size_style: ['size', 'style'],
};
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL'];

function sizeRank(value: string): number {
  const at = SIZE_ORDER.indexOf(value.trim().toUpperCase());
  if (at >= 0) return at;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? 100 + number : Number.POSITIVE_INFINITY;
}

/** The axes of a product's options, or null to keep the plain list (no kind, odd labels). */
export function splitVariants(
  kind: string | null | undefined,
  variants: readonly Variant[],
): VariantSplit | null {
  const kinds = kind ? KIND_AXES[kind] : undefined;
  if (!kinds || variants.length === 0) return null;
  const parts = new Map<string, readonly string[]>();
  for (const variant of variants) {
    const values = kinds.length === 1 ? [variant.label] : variant.label.split(SEPARATOR);
    if (values.length !== kinds.length || values.some((value) => value.trim() === '')) return null;
    parts.set(
      variant.id,
      values.map((value) => value.trim()),
    );
  }
  const axes = kinds.map((axisKind, index) => {
    const values = [...new Set([...parts.values()].map((values) => values[index] ?? ''))];
    if (axisKind === 'size') {
      // Stable: unknown sizes keep the shop's order, after the known ones.
      values.sort((a, b) => {
        const ra = sizeRank(a);
        const rb = sizeRank(b);
        return ra === rb ? 0 : ra < rb ? -1 : 1;
      });
    }
    return { kind: axisKind, values };
  });
  const key = (values: readonly string[]) => values.join('\u0000');
  const byKey = new Map([...parts].map(([id, values]) => [key(values), id]));
  return {
    axes,
    valuesOf: (id) => parts.get(id) ?? [],
    find: (values) => byKey.get(key(values)),
  };
}

/**
 * The option to show when the client picks `value` on axis `axis`: the same other values when
 * that option exists, else the first option with this value that is in stock, else the first.
 */
export function pickVariant(
  split: VariantSplit,
  current: string,
  axis: number,
  value: string,
  inStock: (id: string) => boolean,
): string | undefined {
  const values = [...split.valuesOf(current)];
  values[axis] = value;
  const exact = split.find(values);
  if (exact) return exact;
  // Only the first row (the colour) moves to another option; a later row never jumps.
  if (axis > 0) return undefined;
  const matching = split.axes[1]?.values
    .map((other) => split.find([value, other]))
    .filter((id): id is string => id !== undefined);
  return matching?.find(inStock) ?? matching?.[0];
}

/**
 * How a value shows. First row: out only when none of its options is in stock. Later rows:
 * missing when the shop has no such pair (disabled), out when that option is sold out (crossed).
 */
export function valueState(
  split: VariantSplit,
  current: string,
  axis: number,
  value: string,
  inStock: (id: string) => boolean,
): 'ok' | 'out' | 'missing' {
  if (axis === 0) {
    const ids =
      split.axes.length === 1
        ? [split.find([value])]
        : (split.axes[1]?.values.map((other) => split.find([value, other])) ?? []);
    return ids.some((id) => id !== undefined && inStock(id)) ? 'ok' : 'out';
  }
  const values = [...split.valuesOf(current)];
  values[axis] = value;
  const id = split.find(values);
  return id === undefined ? 'missing' : inStock(id) ? 'ok' : 'out';
}

const COLORS: readonly (readonly [readonly string[], string])[] = [
  [['bleu marine', 'marine', 'navy', 'كحلي'], '#1f2d52'],
  [['bleu ciel', 'ciel', 'sky'], '#8ec5ec'],
  [['noir', 'black', 'أسود', 'اسود'], '#1b1b1f'],
  [['blanc', 'white', 'أبيض', 'ابيض'], '#ffffff'],
  [['ecru', 'creme', 'cream', 'ivoire', 'ivory'], '#f3ead7'],
  [['gris', 'grey', 'gray', 'رمادي'], '#8c929c'],
  [['beige', 'بيج'], '#e8d9bf'],
  [['camel', 'caramel'], '#c19a6b'],
  [['marron', 'brun', 'chocolat', 'brown', 'بني'], '#7a4a2a'],
  [['bordeaux', 'burgundy', 'عنابي'], '#6d1a2b'],
  [['rouge', 'red', 'أحمر', 'احمر'], '#c62828'],
  [['rose', 'pink', 'وردي'], '#f2a7c3'],
  [['orange', 'برتقالي'], '#f08a24'],
  [['jaune', 'moutarde', 'yellow', 'أصفر', 'اصفر'], '#f2c94c'],
  [['kaki', 'khaki', 'olive', 'زيتي'], '#6b6b3a'],
  [['vert', 'green', 'أخضر', 'اخضر'], '#2e7d32'],
  [['turquoise', 'turquoise'], '#1fb5ad'],
  [['bleu', 'blue', 'أزرق', 'ازرق'], '#2957f5'],
  [['violet', 'mauve', 'lilas', 'purple', 'بنفسجي'], '#7b4fbf'],
  [['dore', 'or', 'gold', 'ذهبي'], '#c9a23f'],
  [['argent', 'argente', 'silver', 'فضي'], '#c0c4cc'],
];

/** The swatch colour of a colour name, or null when it is not a plain colour (« Imprimé »). */
export function swatchColor(name: string): string | null {
  const plain = name
    .normalize('NFD')
    // Accents, and Arabic hamza and short vowels.
    .replace(/[\u0300-\u036f\u064b-\u065f]/g, '')
    .toLowerCase()
    .trim();
  for (const [names, hex] of COLORS) {
    for (const word of names) {
      if (plain === word || plain.startsWith(`${word} `)) return hex;
    }
  }
  return null;
}
