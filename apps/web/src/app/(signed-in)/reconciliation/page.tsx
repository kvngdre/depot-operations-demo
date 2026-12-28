import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Notice } from '@/components/notice';
import { ReconciliationBadge } from '@/components/status';
import { OpenVariances, shortCount, Variance } from '@/components/variance';
import { getJson, requireUser } from '@/lib/api';
import type { ReconciliationPage, RunningVariance } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';
import { UUID } from '@/lib/send';

export const metadata: Metadata = { title: 'Reconciliation' };

export default async function ReconciliationsPage({ searchParams }: PageProps<'/reconciliation'>) {
  const { role } = await requireUser();
  if (role === 'CUSTOMER') notFound();

  const params = await searchParams;
  const [tank, cursor] = [params.tank, params.cursor].map((value) =>
    UUID.test(String(value)) ? String(value) : undefined,
  );
  const query = new URLSearchParams({ limit: '20' });
  if (tank) query.set('tankId', tank);
  if (cursor) query.set('cursor', cursor);
  const [open, running, page] = await Promise.all([
    getJson<ReconciliationPage>('/reconciliations?status=OPEN&limit=100'),
    getJson<RunningVariance[]>('/reconciliations/running-variance'),
    getJson<ReconciliationPage>(`/reconciliations?${query}`),
  ]);
  const href = (next?: string) =>
    `/reconciliation?${new URLSearchParams({ ...(tank && { tank }), ...(next && { cursor: next }) })}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Reconciliation</h1>
        {role === 'OPERATIONS' && (
          <Link href="/reconciliation/dip" className="button-primary inline-flex items-center">
            Record a dip
          </Link>
        )}
      </div>
      <p className="mt-2 text-slate-700">
        Compares what the records say each tank holds with what a dip measured.
      </p>

      <section className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Open variances ({open.items.length})</h2>
        <OpenVariances rows={open.items} canClose={role === 'ADMIN'} />
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Running variance</h2>
        <p className="mt-1 text-slate-700">
          Each tank’s total over its last 10 periods, biggest shortage first. Small shortages that
          each pass can add up to a real loss.
        </p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[...running]
            .sort((a, b) => a.totalLitres - b.totalLitres)
            .map((row) => (
              <li key={row.tankId} className="card p-4">
                <h3 className="font-semibold">{row.tank}</h3>
                <p className="mt-1">
                  <Variance litres={row.totalLitres} />
                </p>
                <p className="mt-1 text-sm text-slate-700">{shortCount(row)}</p>
              </li>
            ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">All periods</h2>
        <form
          key={tank}
          action="/reconciliation"
          className="card mt-3 flex flex-wrap items-end gap-3 p-4 text-sm font-medium"
        >
          <label className="min-w-48 flex-1 sm:flex-none">
            Tank
            <select name="tank" defaultValue={tank ?? ''} className="field mt-1">
              <option value="">All tanks</option>
              {running.map((row) => (
                <option key={row.tankId} value={row.tankId}>
                  {row.tank}
                </option>
              ))}
            </select>
          </label>
          <button className="button-secondary">Show</button>
        </form>
        {page.items.length === 0 ? (
          <Notice>No dips have been recorded for this tank yet.</Notice>
        ) : (
          <ul className="card mt-4 divide-y divide-slate-200">
            {page.items.map((row) => (
              <li
                key={row.id}
                className="relative grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 p-4 focus-within:bg-slate-50 hover:bg-slate-50 md:grid-cols-[1fr_1.4fr_1.4fr_10rem]"
              >
                <Link
                  href={`/reconciliation/${row.id}`}
                  className="link after:absolute after:inset-0"
                >
                  {row.tank}
                  <span className="sr-only">, dipped {formatDateTime(row.dippedAt)}</span>
                </Link>
                <time
                  dateTime={row.dippedAt}
                  className="col-span-2 row-start-2 text-sm text-slate-600 md:col-span-1 md:row-start-auto"
                >
                  {formatDateTime(row.dippedAt)}
                </time>
                <span className="col-span-2 row-start-3 md:col-span-1 md:row-start-auto">
                  <Variance litres={row.varianceLitres} />
                </span>
                <span className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto">
                  <ReconciliationBadge status={row.status} />
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-slate-600">Newest first. Times are Africa/Lagos.</p>
        <nav aria-label="Pages" className="mt-4 flex gap-3">
          {cursor && (
            <Link href={href()} className="button-secondary">
              Back to newest
            </Link>
          )}
          {page.nextCursor && (
            <Link href={href(page.nextCursor)} className="button-secondary">
              Older periods
            </Link>
          )}
        </nav>
      </section>
    </>
  );
}
