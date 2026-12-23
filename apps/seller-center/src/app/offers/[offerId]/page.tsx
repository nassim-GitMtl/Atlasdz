import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { UuidSchema } from '@atlas/contracts';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { OfferForm } from '@/components/forms';
import { StatusBadge } from '@/components/status-badge';
import { getOffer, listOfferProducts } from '@/lib/api';
import {
  copy,
  href,
  localeFrom,
  localized,
  type SearchParams,
  lang,
  withVariant,
} from '@/lib/i18n';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

export default async function EditOffer({
  params,
  searchParams,
}: {
  readonly params: Promise<{ offerId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { offerId } = await params;
  if (!UuidSchema.safeParse(offerId).success) notFound();
  const locale = localeFrom((await searchParams).lang);
  const t = copy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  // The product's photo and title only feed the promotion preview: the page works without them.
  const [result, products] = await Promise.all([
    getOffer(token, offerId)
      .then((offer) => ({ offer, error: undefined }))
      .catch((error: unknown) => ({ offer: undefined, error })),
    listOfferProducts(token)
      .then((list) => list.items)
      .catch(() => []),
  ]);
  const listed = products.find((item) => item.id === result.offer?.productId);
  const product = listed
    ? {
        title: withVariant(
          localized(listed.title, locale) ?? '',
          result.offer?.variantLabel ?? null,
        ),
        imageUrl: listed.imageUrl ?? null,
      }
    : undefined;
  return (
    <Shell locale={locale} currentPath={`/offers/${offerId}`} signedIn local={local}>
      <Link className="back-link" href={href('/offers', locale)}>
        {t.back}
      </Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{t.offers}</span>
          <h1>{t.editOffer}</h1>
          <p>
            {lang(
              locale,
              'Ajustez votre prix, votre disponibilité et votre délai de préparation',
              'تعديل السعر والتوفر ومدة التحضير',
              'Adjust your price, availability and preparation time',
            )}
          </p>
        </div>
      </div>
      {result.offer ? (
        <section className="form-panel">
          <div className="offer-edit-context">
            <StatusBadge code={result.offer.status} locale={locale} />
            <span className="muted" title={result.offer.id}>
              #{result.offer.id.slice(0, 8)}
            </span>
          </div>
          {result.offer.status === 'REJECTED' && result.offer.rejectionReason && (
            <p className="alert-box" role="status">
              {lang(locale, 'Motif du refus : ', 'سبب الرفض: ', 'Refusal reason: ')}
              {result.offer.rejectionReason}
              <br />
              {lang(
                locale,
                'Corrigez l’offre puis enregistrez-la : elle repart en validation.',
                'عدّل العرض واحفظه لإرساله للمراجعة من جديد.',
                'Fix the offer, then save it: it goes back for review.',
              )}
            </p>
          )}
          {['PENDING_REVIEW', 'APPROVED', 'REJECTED'].includes(result.offer.status) ? (
            <OfferForm
              key={result.offer.rowVersion}
              offer={result.offer}
              locale={locale}
              products={[]}
              product={product}
            />
          ) : (
            <p role="status">{t.offerLocked}</p>
          )}
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath={`/offers/${offerId}`} />
      )}
    </Shell>
  );
}
