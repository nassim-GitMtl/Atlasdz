import { Plus } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Fragment } from 'react';
import { CategoryCreateForm, CategoryEditForm } from '@/components/admin-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { getCategories } from '@/lib/admin';
import { adminCopy } from '@/lib/admin-copy';
import { href, localeFrom, type SearchParams } from '@/lib/i18n';
import { accessToken } from '@/lib/session';
import { WorkspaceSummary } from '@/components/workspace-summary';
import { lang } from '@/lib/i18n';

/** The shop's categories (administrator): a table, one row opened for editing at a time. */
export default async function AdminCategories({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const t = adminCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const result = await getCategories(token)
    .then((data) => ({ items: data.items, error: undefined }))
    .catch((error: unknown) => ({ items: undefined, error }));
  const editing = typeof query.edit === 'string' ? query.edit : undefined;
  const creating = query.new === '1';
  const list = href('/admin/categories', locale);
  const restriction = {
    STANDARD: t.standard,
    REVIEW_REQUIRED: t.reviewRequired,
    PROHIBITED: t.prohibited,
  } as const;
  return (
    <Shell locale={locale} currentPath="/admin/categories" signedIn>
      <div className="page-heading">
        <div>
          <h1>{t.categories}</h1>
          <p>{t.categoriesBody}</p>
        </div>
        {!creating && (
          <Link className="button" href={`${list}&new=1`}>
            <Plus aria-hidden="true" size={16} weight="bold" />
            {t.newCategory}
          </Link>
        )}
      </div>
      {result.items && (
        <WorkspaceSummary
          items={[
            { label: t.categories, value: result.items.length },
            {
              label: t.active,
              value: result.items.filter((c) => c.status === 'ACTIVE').length,
              tone: 'good',
            },
            {
              label: lang(locale, 'Produits classés', 'المنتجات المصنفة', 'Categorized products'),
              value: result.items.reduce((sum, c) => sum + c.products, 0),
            },
          ]}
        />
      )}
      {creating && (
        <section className="panel panel--pad" aria-labelledby="new-category">
          <div className="panel-head" style={{ padding: 0, border: 0 }}>
            <h2 id="new-category">{t.newCategory}</h2>
            <Link className="button secondary small" href={list}>
              {t.cancel}
            </Link>
          </div>
          <CategoryCreateForm locale={locale} />
        </section>
      )}
      {result.items ? (
        <section className="panel" aria-label={t.categories}>
          {result.items.length === 0 ? (
            <p className="panel-empty">{t.noCategories}</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table data-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t.categoryCol}</th>
                    <th scope="col" className="end">
                      {t.arabic}
                    </th>
                    <th scope="col">{t.english}</th>
                    <th scope="col">{t.status}</th>
                    <th scope="col">{t.restriction}</th>
                    <th scope="col" className="num">
                      {t.products}
                    </th>
                    <th scope="col">
                      <span className="sr-only">{t.edit}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((category) => (
                    <Fragment key={category.id}>
                      <tr>
                        <td>
                          <strong>{category.title.fr}</strong>
                          <small className="row-ref mono">{category.slug}</small>
                        </td>
                        <td className="end" data-label={t.arabic}>
                          <span lang="ar" dir="rtl">
                            {category.title.ar}
                          </span>
                        </td>
                        <td data-label={t.english}>
                          <span lang="en">{category.title.en ?? '—'}</span>
                        </td>
                        <td data-label={t.status}>
                          <span
                            className={`badge badge--${category.status === 'ACTIVE' ? 'good' : 'plain'}`}
                          >
                            {category.status === 'ACTIVE' ? t.active : t.inactive}
                          </span>
                        </td>
                        <td className="muted" data-label={t.restriction}>
                          {restriction[category.restrictionClass]}
                        </td>
                        <td className="num" data-label={t.products}>
                          {category.products}
                        </td>
                        <td className="end">
                          {editing !== category.id && (
                            <Link
                              className="button secondary small"
                              href={`${list}&edit=${category.id}`}
                              aria-label={`${t.edit} · ${category.title.fr}`}
                            >
                              {t.edit}
                            </Link>
                          )}
                        </td>
                      </tr>
                      {editing === category.id && (
                        <tr className="edit-row">
                          <td colSpan={7}>
                            <CategoryEditForm
                              category={category}
                              locale={locale}
                              cancelHref={list}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <ServiceState error={result.error} locale={locale} retryPath="/admin/categories" />
      )}
    </Shell>
  );
}
