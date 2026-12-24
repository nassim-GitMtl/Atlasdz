import { EXPENSE_LABELS, MonthSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { moneyLines } from '@/lib/accounts';
import { getAccounts } from '@/lib/api';
import { csvResponse } from '@/lib/csv-response';
import { accessToken } from '@/lib/session';

/** A number, not text: a cost starts with « - », which the CSV writer guards in text cells. */
const dzd = (minor: number) => minor / 100;

/** The month's accounts as CSV, for the shop's accountant. */
export async function GET(request: NextRequest) {
  const token = await accessToken();
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const month = MonthSchema.safeParse(request.nextUrl.searchParams.get('month'));
  if (!month.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const a = await getAccounts(token, month.data).catch(() => null);
  if (!a) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  return csvResponse(
    `bilan-${a.month}`,
    ['rubrique', 'detail', 'pieces', 'ventes_da', 'cout_da', 'resultat_da'],
    [
      ...moneyLines(a).map((line) => ['Bilan', line.words[0], '', '', '', dzd(line.minor)]),
      ['Bilan', 'Bénéfice', '', '', '', dzd(a.profitMinor)],
      ...a.products.map((item) => [
        'Produit',
        item.variantLabel ? `${item.title.fr} — ${item.variantLabel}` : item.title.fr,
        item.pieces,
        dzd(item.salesMinor),
        item.costMinor === null ? '' : dzd(item.costMinor),
        item.profitMinor === null ? '' : dzd(item.profitMinor),
      ]),
      ...a.expenses.map((item) => [
        'Dépense',
        `${EXPENSE_LABELS[item.category].fr}${item.note ? ` — ${item.note}` : ''} (${item.monthly ? 'chaque mois' : item.spentOn})`,
        '',
        '',
        '',
        dzd(-item.amountMinor),
      ]),
    ],
  );
}
