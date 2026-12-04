import { NextResponse } from 'next/server';
import { getSellerBilling } from '@/lib/api';
import { accessToken } from '@/lib/session';
import { csvResponse } from '@/lib/csv-response';

/** Owner-scoped results only; formula-neutralised CSV, no customer information. */
export async function GET() {
  const token = await accessToken();
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const billing = await getSellerBilling(token).catch(() => null);
  if (!billing) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  if (billing.plan !== 'PRO') return NextResponse.json({ error: 'pro_required' }, { status: 403 });
  return csvResponse(
    'publicites',
    [
      'promotion_id',
      'product',
      'placement',
      'status',
      'starts_at',
      'ends_at',
      'views',
      'clicks',
      'attributed_orders',
      'attributed_sales_dzd',
      'price_dzd',
    ],
    billing.promotions.map((p) => [
      p.promotionId,
      p.productTitle ?? '',
      p.kind,
      p.status,
      p.startsAt ?? '',
      p.endsAt ?? '',
      p.views,
      p.clicks,
      p.orders,
      (p.salesMinor / 100).toFixed(2),
      (p.priceMinor / 100).toFixed(2),
    ]),
  );
}
