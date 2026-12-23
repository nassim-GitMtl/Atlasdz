import { MagnifyingGlass, Users } from '@phosphor-icons/react/dist/ssr';
import { redirect } from 'next/navigation';
import { EmptyState, StatusBadge } from '@/components/status-badge';
import { AccountActionForm } from '@/components/admin-forms';
import { Shell } from '@/components/shell';
import { ServiceState } from '@/components/states';
import { findCustomers } from '@/lib/admin';
import { accountsCopy } from '@/lib/accounts-copy';
import { href, localeFrom, type SearchParams } from '@/lib/i18n';
import { orderDate } from '@/lib/orders-copy';
import { accessToken } from '@/lib/session';

/** Staff find a customer by email to see the account or delete it. */
export default async function AdminCustomers({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const locale = localeFrom(query.lang);
  const t = accountsCopy[locale];
  const token = await accessToken();
  if (!token) redirect(href('/login', locale));
  const email = typeof query.email === 'string' ? query.email.trim() : '';
  const result =
    email.length >= 3
      ? await findCustomers(token, email)
          .then((data) => ({ items: data.items, error: undefined }))
          .catch((error: unknown) => ({ items: undefined, error }))
      : null;
  return (
    <Shell locale={locale} currentPath="/admin/customers" signedIn>
      <div className="page-heading">
        <div>
          <h1>{t.customers}</h1>
          <p>{t.customersBody}</p>
        </div>
      </div>
      <section className="panel">
        <form className="toolbar" action="/admin/customers" method="get" role="search">
          <input type="hidden" name="lang" value={locale} />
          <label className="search-field" htmlFor="customer-email">
            <MagnifyingGlass aria-hidden="true" size={16} />
            <span className="sr-only">{t.email}</span>
            <input
              id="customer-email"
              name="email"
              type="search"
              minLength={3}
              maxLength={254}
              defaultValue={email}
              placeholder={t.email}
              required
            />
            <button type="submit">{t.search}</button>
          </label>
        </form>
        {!result ? (
          <EmptyState icon={Users} title={t.customersBody} />
        ) : !result.items ? (
          <ServiceState error={result.error} locale={locale} retryPath="/admin/customers" />
        ) : result.items.length === 0 ? (
          <div aria-live="polite">
            <EmptyState icon={Users} title={t.none} />
          </div>
        ) : (
          <div className="table-scroll" aria-live="polite">
            <table className="data-table data-table--stack">
              <thead>
                <tr>
                  <th scope="col">{t.email}</th>
                  <th scope="col">{t.status}</th>
                  <th scope="col" className="num">
                    {t.orders}
                  </th>
                  <th scope="col">
                    <span className="sr-only">{t.closeCustomer}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((customer) => (
                  <tr key={customer.userId}>
                    <td>
                      <strong>{customer.email}</strong>
                      <small className="row-ref">{orderDate(customer.createdAt, locale)}</small>
                    </td>
                    <td data-label={t.status}>
                      <StatusBadge code={customer.status} locale={locale} />
                    </td>
                    <td className="num" data-label={t.orders}>
                      <span>
                        {customer.orders}
                        {customer.openOrders > 0 && (
                          <small className="row-ref">
                            {customer.openOrders} {t.openOrders}
                          </small>
                        )}
                      </span>
                    </td>
                    <td className="end">
                      <AccountActionForm
                        action="close-customer"
                        id={customer.userId}
                        label={t.closeCustomer}
                        locale={locale}
                        danger
                        warning={t.closeCustomerWarn}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Shell>
  );
}
