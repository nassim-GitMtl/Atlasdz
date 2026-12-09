import { UuidSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { getCourierDesks } from '@/lib/catalog-api';

/** A courier's offices near the customer's commune (checkout). */
export async function GET(request: NextRequest) {
  const accountId = UuidSchema.safeParse(request.nextUrl.searchParams.get('accountId'));
  const destinationId = UuidSchema.safeParse(request.nextUrl.searchParams.get('destinationId'));
  if (!accountId.success || !destinationId.success)
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  try {
    const items = await getCourierDesks(accountId.data, destinationId.data);
    return NextResponse.json({ items }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
