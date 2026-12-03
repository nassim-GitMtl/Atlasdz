import { UuidSchema } from '@atlas/contracts';
import { NextResponse, type NextRequest } from 'next/server';
import { countSponsoredClick } from '@/lib/catalog-api';
import { localizedHref, resolveLocale } from '@/lib/i18n';
import { addClick, SPONSORED_COOKIE, SPONSORED_MAX_AGE } from '@/lib/sponsored-clicks';

/**
 * A sponsored product or featured shop was opened: the click is counted for the seller's
 * statistics (and its id kept for 7 days to credit an order), then the shopper lands on the
 * product or the shop.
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
  const clickId = UuidSchema.safeParse(id).success ? await countSponsoredClick(id) : null;
  const response = NextResponse.redirect(new URL(target, url.origin), 303);
  // Only the click's id, so the buyer's next order can be credited to the seller's promotion.
  if (clickId)
    response.cookies.set(
      SPONSORED_COOKIE,
      addClick(request.cookies.get(SPONSORED_COOKIE)?.value, clickId),
      {
        httpOnly: true,
        sameSite: 'lax',
        secure: url.protocol === 'https:',
        path: '/',
        maxAge: SPONSORED_MAX_AGE,
      },
    );
  return response;
}
