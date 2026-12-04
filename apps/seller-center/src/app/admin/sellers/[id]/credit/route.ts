import { NextResponse } from 'next/server';
import { getSellerCredit } from '@/lib/admin';
import { csvResponse } from '@/lib/csv-response';
import { accessToken } from '@/lib/session';

/** Staff: a seller's ad credit history as CSV (bookkeeping). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = await accessToken();
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await params;
  const credit = await getSellerCredit(token, id).catch(() => null);
  if (!credit) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  return csvResponse(
    'credit-publicitaire',
    ['date', 'operation', 'reason', 'detail', 'amount_dzd', 'balance_after_dzd'],
    credit.history.map((e) => [
      e.at,
      e.kind,
      e.reason ?? '',
      e.note ?? e.reference ?? '',
      (e.amountMinor / 100).toFixed(2),
      (e.afterMinor / 100).toFixed(2),
    ]),
  );
}
