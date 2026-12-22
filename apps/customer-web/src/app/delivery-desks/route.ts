import { UuidSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { getShopDesks } from '@/lib/catalog-api';

/** The shop's Yalidine offices for the customer's commune (livraison simple, no account). */
export async function GET(request: NextRequest) {
  const sellerId = UuidSchema.safeParse(request.nextUrl.searchParams.get('sellerId'));
  const destinationId = UuidSchema.safeParse(request.nextUrl.searchParams.get('destinationId'));
  if (!sellerId.success || !destinationId.success)
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  try {
    return NextResponse.json(await getShopDesks(sellerId.data, destinationId.data), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ connected: false, scope: 'NONE', items: [] });
  }
}
