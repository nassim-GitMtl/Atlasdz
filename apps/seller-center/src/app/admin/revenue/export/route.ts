import { NextResponse } from 'next/server';
import { getAdminBilling } from '@/lib/admin';
import { cell } from '@/lib/csv';
import { accessToken } from '@/lib/session';

/** Staff: one month's seller statements as CSV (Excel/LibreOffice), for bookkeeping. */
export async function GET(request: Request) {
  const token = await accessToken();
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const asked = new URL(request.url).searchParams.get('month') ?? '';
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : undefined;
  const billing = await getAdminBilling(token, month).catch(() => null);
  if (!billing) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  const dzd = (minor: number) => (minor / 100).toFixed(2);
  const header = [
    'month',
    'seller',
    'reference',
    'delivered_orders',
    'sales_dzd',
    'commission_dzd',
    'promotions_dzd',
    'ad_credit_applied_dzd',
    'plan_dzd',
    'total_dzd',
    'status',
    'due_at',
    'paid_at',
    'paid_method',
  ];
  const lines = billing.statements.map((s) =>
    [
      s.month,
      s.sellerName,
      s.reference ?? '',
      String(s.deliveredOrders),
      dzd(s.salesMinor),
      dzd(s.commissionMinor),
      dzd(s.promotionsMinor),
      dzd(s.adCreditMinor),
      dzd(s.planMinor),
      dzd(s.totalMinor),
      s.status,
      s.dueAt ?? '',
      s.paidAt ?? '',
      s.paidMethod ?? '',
    ]
      .map(cell)
      .join(','),
  );
  const csv = `\uFEFF${[header.map(cell).join(','), ...lines].join('\r\n')}\r\n`;
  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="releves-${billing.month}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
