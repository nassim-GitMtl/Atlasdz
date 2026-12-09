import { UuidSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { getDeliveryOptions } from '@/lib/catalog-api';

/** Atlas DZ's couriers per shop for a commune (checkout and product pages; no account needed). */
export async function GET(request: NextRequest) {
  const destinationId = UuidSchema.safeParse(request.nextUrl.searchParams.get('destinationId'));
  const sellerIds = (request.nextUrl.searchParams.get('sellerIds') ?? '')
    .split(',')
    .filter(Boolean);
  if (
    !destinationId.success ||
    sellerIds.length === 0 ||
    sellerIds.length > 20 ||
    !sellerIds.every((id) => UuidSchema.safeParse(id).success)
  )
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  try {
    const sellers = await getDeliveryOptions(destinationId.data, sellerIds);
    return NextResponse.json({ sellers }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
