import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Loading } from '@/components/loading';
import { Notice } from '@/components/notice';
import { ORDER_STATUSES, OrderBadge, orderStatusLabel } from '@/components/status';
import { getJson, requireUser } from '@/lib/api';
import type { OrderPage, OrderStatus, UserRole } from '@/lib/api-types';
import { formatDateTime, formatLitres } from '@/lib/format';

export const metadata: Metadata = { title: 'Orders' };

interface Filters {
  status?: OrderStatus;
  cursor?: string;
}

export default async function OrdersPage({ searchParams }: PageProps<'/orders'>) {
  const { role } = await requireUser();
  const params = await searchParams;
  // Anything unknown in the address is ignored.
  const filters: Filters = {
    status: ORDER_STATUSES.find((status) => status === params.status),
    cursor: /^[1-9]\d{0,8}$/.test(String(params.cursor)) ? String(params.cursor) : undefined,
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {role === 'CUSTOMER' ? 'Your orders' : 'Orders'}
        </h1>
        {role === 'CUSTOMER' && (
          <Link href="/orders/new" className="button-primary inline-flex items-center">
            Place an order
          </Link>
        )}
      </div>

      <form
        key={filters.status}
        action="/orders"
        className="card mt-6 flex flex-wrap items-end gap-3 p-4"
      >
        <label className="min-w-48 flex-1 text-sm font-medium sm:flex-none">
          Status
          <select name="status" defaultValue={filters.status ?? ''} className="field mt-1">
            <option value="">Any</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {orderStatusLabel(status)}
              </option>
            ))}
          </select>
        </label>
        <button className="button-secondary">Show</button>
      </form>

      <Suspense key={hrefFor(filters)} fallback={<Loading />}>
        <OrderList filters={filters} role={role} />
      </Suspense>
    </>
  );
}

async function OrderList({ filters, role }: { filters: Filters; role: UserRole }) {
  const query = new URLSearchParams({ limit: '20', ...definedOnly(filters) });
  const { items, nextCursor } = await getJson<OrderPage>(`/orders?${query}`);
  const isCustomer = role === 'CUSTOMER';

  return (
    <>
      {items.length === 0 ? (
        <Notice>
          {filters.status || filters.cursor ? (
            <>
              No orders match.{' '}
              <Link href="/orders" className="link">
                Show all orders
              </Link>
            </>
          ) : isCustomer ? (
            'You have no orders yet. Place your first one to get started.'
          ) : (
            'There are no orders yet.'
          )}
        </Notice>
      ) : (
        <ul className="card mt-6 divide-y divide-slate-200">
          {items.map((order) => (
            <li
              key={order.id}
              className="relative grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 p-4 focus-within:bg-slate-50 hover:bg-slate-50 md:grid-cols-[7rem_1.4fr_1fr_10rem_11rem]"
            >
              {/* Stretched over the whole row, so it is easy to tap. */}
              <Link href={`/orders/${order.id}`} className="link after:absolute after:inset-0">
                {order.reference}
              </Link>
              <span className="col-span-2 md:order-none md:col-span-1">
                {isCustomer ? order.product.name : order.customer.name}
              </span>
              <span className="text-slate-700">
                {!isCustomer && `${order.product.code}, `}
                {formatLitres(order.volumeLitres)}
              </span>
              <span className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto">
                <OrderBadge status={order.status} />
              </span>
              <time
                dateTime={order.createdAt}
                className="col-span-2 text-sm text-slate-600 md:col-span-1 md:text-right"
              >
                <span className="sr-only">Placed </span>
                {formatDateTime(order.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-slate-600">Newest first. Times are Africa/Lagos.</p>
      <nav aria-label="Pages" className="mt-4 flex gap-3">
        {filters.cursor && (
          <Link href={hrefFor({ ...filters, cursor: undefined })} className="button-secondary">
            Back to newest
          </Link>
        )}
        {nextCursor && (
          <Link
            href={hrefFor({ ...filters, cursor: String(nextCursor) })}
            className="button-secondary"
          >
            Older orders
          </Link>
        )}
      </nav>
    </>
  );
}

const definedOnly = (filters: Filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) as Record<
    string,
    string
  >;
const hrefFor = (filters: Filters) => `/orders?${new URLSearchParams(definedOnly(filters))}`;
