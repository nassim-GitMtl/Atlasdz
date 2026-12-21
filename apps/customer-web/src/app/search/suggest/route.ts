import { NextResponse, type NextRequest } from 'next/server';
import { getProductPage } from '@/lib/catalog-api';
import { resolveLocale, text } from '@/lib/i18n';
import { purchasableOffers, startingChoice } from '@/lib/packs';

/** Up to six products matching what the shopper is typing (title, slug, lowest price). */
export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim();
  const locale = resolveLocale(request.nextUrl.searchParams.get('lang') ?? undefined);
  if (query.length < 2 || query.length > 60) return NextResponse.json({ items: [] });
  try {
    const page = await getProductPage({ query, limit: 6 });
    const items = page.items.flatMap((product) => {
      const [choice] = purchasableOffers(product.offers)
        .map(startingChoice)
        .sort((a, b) => a.priceMinor - b.priceMinor);
      return choice
        ? [
            {
              slug: product.slug,
              title: text(product.title, locale),
              priceMinor: choice.priceMinor,
              packSize: choice.size,
            },
          ]
        : [];
    });
    return NextResponse.json({ items }, { headers: { 'cache-control': 'public, max-age=30' } });
  } catch {
    return NextResponse.json({ items: [] }, { status: 503 });
  }
}
