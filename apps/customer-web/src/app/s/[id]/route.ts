import { UuidSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { countSponsoredClick } from '@/lib/catalog-api';
import { localizedHref, resolveLocale } from '@/lib/i18n';

/**
 * A sponsored product or featured shop was opened: the click is counted for the seller's
 * statistics, then the shopper lands on the product or the shop.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = request.nextUrl;
  const locale = resolveLocale(url.searchParams.get('lang') ?? undefined);
  const to = url.searchParams.get('to') ?? '';
  const shop = url.searchParams.get('shop') === '1';
  const target = /^[a-z0-9][a-z0-9-]{0,199}$/.test(to)
    ? localizedHref(shop ? `/store/${to}` : `/product/${to}`, locale)
    : localizedHref('/', locale);
  if (UuidSchema.safeParse(id).success) await countSponsoredClick(id);
  return NextResponse.redirect(new URL(target, url.origin), 303);
}
