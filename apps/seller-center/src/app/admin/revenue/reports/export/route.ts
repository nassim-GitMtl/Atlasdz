import { NextResponse } from 'next/server';
import { getRevenueReport } from '@/lib/admin';
import { csvResponse } from '@/lib/csv-response';
import { accessToken } from '@/lib/session';

/** Staff: revenue by month and by source, as CSV (bookkeeping). */
export async function GET(request: Request) {
  const token = await accessToken();
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const months = new URL(request.url).searchParams.get('months') === '12' ? 12 : 6;
  const report = await getRevenueReport(token, months).catch(() => null);
  if (!report) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  const dzd = (minor: number) => (minor / 100).toFixed(2);
  return csvResponse(
    'revenus',
    [
      'month',
      'commission_dzd',
      'promotions_dzd',
      'plans_dzd',
      'total_dzd',
      'ad_credit_used_dzd',
      'estimate',
    ],
    report.months.map((m) => [
      m.month,
      dzd(m.commissionMinor),
      dzd(m.promotionsMinor),
      dzd(m.planMinor),
      dzd(m.commissionMinor + m.promotionsMinor + m.planMinor),
      dzd(m.creditMinor),
      m.estimate ? 'yes' : 'no',
    ]),
  );
}
