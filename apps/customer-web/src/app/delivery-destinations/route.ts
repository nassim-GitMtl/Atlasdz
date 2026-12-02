import { UuidSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { getCoverage, getDestinations } from '@/lib/catalog-api';

/**
 * Communes and wilayas for the commune pickers, loaded only on demand: only communes where an
 * order can be placed (by one of `sellerIds`, or by any open shop), so wilayas without one
 * disappear from the lists.
 */
export async function GET(request: NextRequest) {
  const sellerIds = (request.nextUrl.searchParams.get('sellerIds') ?? '')
    .split(',')
    .filter(Boolean);
  if (sellerIds.length > 20 || !sellerIds.every((id) => UuidSchema.safeParse(id).success))
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  try {
    const [destinations, coverage] = await Promise.all([
      getDestinations(),
      getCoverage(sellerIds.length > 0 ? sellerIds : undefined),
    ]);
    const served = new Set(coverage.flatMap((seller) => seller.destinationIds));
    const items = destinations
      .filter((d) => d.kind !== 'WILAYA' && served.has(d.id))
      .map((d) => ({
        id: d.id,
        name: d.name,
        wilaya: d.wilaya ? { id: d.wilaya.id, code: d.wilaya.code, name: d.wilaya.name } : null,
      }));
    return NextResponse.json({ items }, { headers: { 'cache-control': 'public, max-age=60' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
