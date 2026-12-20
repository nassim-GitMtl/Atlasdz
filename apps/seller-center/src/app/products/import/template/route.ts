import { importTemplate } from '@/lib/product-import';

/** The spreadsheet template for « Importer un fichier » (owner, 2026-12-20). */
export function GET() {
  return new Response(importTemplate(), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="atlas-dz-produits.csv"',
      'cache-control': 'no-store',
    },
  });
}
