import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { type CSSProperties, Suspense } from 'react';
import { Loading } from '@/components/loading';
import { Notice } from '@/components/notice';
import { VisitBadge } from '@/components/status';
import { getJson, requireUser } from '@/lib/api';
import type { BayResponse, VisitResponse } from '@/lib/api-types';
import { formatDay, formatLitres, formatTime, lagosDay, lagosDayStart } from '@/lib/format';

export const metadata: Metadata = { title: 'Truck schedule' };

export default async function SchedulePage({ searchParams }: PageProps<'/schedule'>) {
  const { role } = await requireUser();
  if (role !== 'ADMIN' && role !== 'OPERATIONS') notFound();

  const today = lagosDay(Date.now());
  const asked = String((await searchParams).day);
  const day = lagosDayStart(asked) ? asked : today;
  const start = lagosDayStart(day)!;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Truck schedule</h1>
      <p className="mt-2 text-slate-700">
        {formatDay(start)}
        {day === today && ' (today)'}. <strong>All times are Africa/Lagos.</strong>
      </p>

      <div className="card mt-6 flex flex-wrap items-end gap-3 p-4">
        <Link href={`/schedule?day=${lagosDay(start, -1)}`} className="button-secondary">
          Previous day
        </Link>
        <Link href={`/schedule?day=${lagosDay(start, 1)}`} className="button-secondary">
          Next day
        </Link>
        {day !== today && (
          <Link href="/schedule" className="button-secondary">
            Today
          </Link>
        )}
        <form key={day} action="/schedule" className="flex flex-1 items-end gap-3 sm:justify-end">
          <label className="min-w-0 flex-1 text-sm font-medium sm:flex-none">
            Day
            <input type="date" name="day" required defaultValue={day} className="field mt-1" />
          </label>
          <button className="button-secondary">Go</button>
        </form>
      </div>

      <Suspense key={day} fallback={<Loading />}>
        <Board from={start} to={lagosDayStart(day, 1)!} />
      </Suspense>
    </>
  );
}

/**
 * On a phone, one bay after another. On a wider screen, a grid with a column for each bay and a row
 * for each start time, so trucks due at the same time line up.
 */
async function Board({ from, to }: { from: string; to: string }) {
  const [bays, all] = await Promise.all([
    getJson<BayResponse[]>('/bays'),
    getJson<VisitResponse[]>(`/visits?${new URLSearchParams({ from, to })}`),
  ]);
  const visits = all.filter((visit) => visit.status !== 'CANCELLED');
  if (visits.length === 0) return <Notice>No trucks are booked for this day.</Notice>;

  // A bay taken out of use still appears on days when it had trucks.
  const shown = bays.filter((bay) => bay.active || visits.some((visit) => visit.bayId === bay.id));
  const times = [...new Set(visits.map((visit) => visit.slotStart))].sort();
  const place = (row: number, column: number) =>
    ({ '--row': row, '--column': column }) as CSSProperties;
  const cell = 'md:[grid-row:var(--row)] md:[grid-column:var(--column)]';

  return (
    <div
      className="mt-6 grid gap-3 md:grid-cols-[4rem_repeat(var(--bays),minmax(0,1fr))]"
      style={{ '--bays': shown.length } as CSSProperties}
    >
      {times.map((time, i) => (
        <div
          key={time}
          aria-hidden="true"
          style={place(i + 2, 1)}
          className={`hidden pt-3 font-semibold md:block ${cell}`}
        >
          {formatTime(time)}
        </div>
      ))}
      {shown.map((bay, column) => {
        const booked = visits.filter((visit) => visit.bayId === bay.id);
        return (
          <section key={bay.id} aria-label={bay.code} className="contents">
            <h2
              style={place(1, column + 2)}
              className={`mt-3 text-lg font-semibold md:mt-0 ${cell}`}
            >
              {bay.code}
            </h2>
            {booked.length === 0 && (
              <p style={place(2, column + 2)} className={`py-3 text-slate-600 ${cell}`}>
                No trucks booked.
              </p>
            )}
            {booked.map((visit) => (
              <article
                key={visit.id}
                style={place(times.indexOf(visit.slotStart) + 2, column + 2)}
                className={`card relative p-3 focus-within:bg-slate-50 hover:bg-slate-50 ${cell}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    <time dateTime={visit.slotStart}>{formatTime(visit.slotStart)}</time> to{' '}
                    <time dateTime={visit.slotEnd}>{formatTime(visit.slotEnd)}</time>
                  </h3>
                  <VisitBadge status={visit.status} />
                </div>
                <p className="mt-2">
                  <Link
                    href={`/orders/${visit.orderId}`}
                    className="link after:absolute after:inset-0"
                  >
                    {visit.orderReference}
                  </Link>
                  , {visit.customer}
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  {visit.truck}, {formatLitres(visit.volumeLitres)} of {visit.product} from{' '}
                  {visit.tank}
                </p>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
