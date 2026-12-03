import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ProductForm } from '@/components/product-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { listProductCategories } from '@/lib/api';
import { href, localeFrom, type SearchParams } from '@/lib/i18n';
import { productsCopy } from '@/lib/products-copy';
import { localAccountsEnabled } from '@/lib/security';
import { accessToken } from '@/lib/session';

/** "Proposer un produit": the five-step guided form, on its own page. */
export default async function NewProduct({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const locale = localeFrom((await searchParams).lang);
  const t = productsCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/', locale));
  const local = localAccountsEnabled(process.env, (await headers()).get('host'));
  const result = await listProductCategories(token)
    .then((categories) => ({ categories: categories.items, error: undefined }))
    .catch((error: unknown) => ({ categories: [], error }));
  return (
    <Shell locale={locale} currentPath="/products/new" signedIn local={local}>
      <Link className="back-link" href={href('/products', locale)}>
        {t.back}
      </Link>
      <h1>{t.newProduct}</h1>
      {result.error ? (
        <ServiceState error={result.error} locale={locale} retryPath="/products/new" />
      ) : (
        <ProductForm locale={locale} requestId={randomUUID()} categories={result.categories} />
      )}
      <p className="muted">{t.listingLimit}</p>
    </Shell>
  );
}
