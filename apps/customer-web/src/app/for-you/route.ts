import { CatalogSlugSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { getProductPage } from '@/lib/catalog-api';

/** Products in stock of one category, for « Pour vous »; what was viewed stays in the browser. */
export async function GET(request: NextRequest) {
  const category = CatalogSlugSchema.safeParse(request.nextUrl.searchParams.get('category'));
  if (!category.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  try {
    const { items } = await getProductPage({
      category: category.data,
      available: true,
      limit: 10,
    });
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
