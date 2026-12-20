import { productProposalIssue, type SubmitProductInput } from '@atlas/contracts';
import { parseCsv } from './csv-import.ts';
import { emptyProductValues, parseProductValues, specField } from './product-input.ts';

/**
 * Bulk product import (owner, 2026-12-20): a spreadsheet becomes products sent for approval,
 * each row checked with the same rules as « Nouveau produit ». Photos are added after.
 */
export const MAX_IMPORT_PRODUCTS = 100;

/** The template's columns, in order (French headers, as sellers fill them in Excel). */
export const IMPORT_COLUMNS = [
  'nom',
  'nom_arabe',
  'categorie',
  'marque',
  'modele',
  'prix_da',
  'stock',
  'description',
] as const;
type Column = (typeof IMPORT_COLUMNS)[number];

/** One example line in the template, so the expected format is obvious. */
export const IMPORT_EXAMPLE = [
  'Crème hydratante 50 ml',
  'كريم مرطب 50 مل',
  'Beauté et soins',
  'Nivea',
  'Soft',
  '1200',
  '15',
  'Crème légère pour le visage et les mains, pour peau normale à sèche. Tube de 50 ml.',
];

export type ImportIssue =
  | 'TITLE_REQUIRED'
  | 'CATEGORY_UNKNOWN'
  | 'PRICE_INVALID'
  | 'STOCK_INVALID'
  | 'DESCRIPTION_TOO_SHORT'
  | 'INVALID';

export interface ImportedProduct {
  /** Spreadsheet line number (the header is line 1). */
  readonly line: number;
  readonly title: string;
  readonly input: SubmitProductInput | null;
  readonly issues: readonly ImportIssue[];
}

export interface ImportCategory {
  readonly id: string;
  readonly slug: string;
  readonly title: { readonly fr: string; readonly ar: string; readonly en?: string | undefined };
}

const fold = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** A category by its name (French, Arabic or English, accents ignored) or its slug. */
function findCategory(categories: readonly ImportCategory[], value: string) {
  const wanted = fold(value);
  if (!wanted) return null;
  return (
    categories.find(
      (category) =>
        fold(category.slug) === wanted ||
        fold(category.title.fr) === wanted ||
        fold(category.title.ar) === wanted ||
        (category.title.en !== undefined && fold(category.title.en) === wanted),
    ) ?? null
  );
}

/**
 * Reads the seller's file. `requestId` makes each product's sending safe to retry.
 * Returns null when the header is not the template's.
 */
export function readProductImport(
  text: string,
  categories: readonly ImportCategory[],
  requestId: (line: number) => string,
): { readonly products: readonly ImportedProduct[]; readonly tooMany: boolean } | null {
  const table = parseCsv(text);
  const header = table[0]?.map((cell) => fold(cell).replace(/ /g, '_'));
  if (!header || !IMPORT_COLUMNS.every((column) => header.includes(column))) return null;
  const at = (cells: string[], column: Column) => (cells[header.indexOf(column)] ?? '').trim();
  const body = table.slice(1);
  const products = body.slice(0, MAX_IMPORT_PRODUCTS).map((cells, index): ImportedProduct => {
    const line = index + 2;
    const issues: ImportIssue[] = [];
    const category = findCategory(categories, at(cells, 'categorie'));
    if (!category) issues.push('CATEGORY_UNKNOWN');
    const price = at(cells, 'prix_da').replace(/\s/g, '').replace(/da$/i, '');
    if (!/^\d{1,9}([.,]\d{1,2})?$/.test(price) || Number(price.replace(',', '.')) <= 0)
      issues.push('PRICE_INVALID');
    const stock = at(cells, 'stock').replace(/\s/g, '') || '0';
    if (!/^\d{1,7}$/.test(stock)) issues.push('STOCK_INVALID');
    const description = at(cells, 'description');
    const values = {
      ...emptyProductValues,
      selling: 'yes',
      price: price.replace(',', '.'),
      quantity: stock,
      requestId: requestId(line),
      categoryId: category?.id ?? '',
      titleFr: at(cells, 'nom'),
      titleAr: at(cells, 'nom_arabe'),
      descriptionFr: description,
      // An empty description: the Atlas DZ team writes it (« Aidez-moi »).
      helpRequested: description === '' ? 'yes' : '',
      [specField('brand')]: at(cells, 'marque'),
      [specField('model')]: at(cells, 'modele'),
    };
    const parsed = parseProductValues(values);
    // Checked on the raw cells too, so a short description shows with the line's other errors.
    const proposal = productProposalIssue({
      title: { fr: values.titleFr, ar: values.titleAr },
      description: { fr: description },
      helpRequested: description === '',
    });
    if (proposal) issues.push(proposal);
    if (!parsed.success && issues.length === 0) issues.push('INVALID');
    return {
      line,
      title: at(cells, 'nom') || at(cells, 'nom_arabe'),
      input: parsed.success && issues.length === 0 ? parsed.data : null,
      issues,
    };
  });
  return { products, tooMany: body.length > MAX_IMPORT_PRODUCTS };
}

/** The template file: header, one example line, UTF-8 with BOM so Excel shows Arabic. */
export function importTemplate(): string {
  const quote = (cell: string) => `"${cell.replace(/"/g, '""')}"`;
  return `\uFEFF${[IMPORT_COLUMNS as readonly string[], IMPORT_EXAMPLE]
    .map((row) => row.map(quote).join(';'))
    .join('\r\n')}\r\n`;
}
