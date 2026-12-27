import Link from 'next/link';
import { VisitBadge, visitStatusLabel } from '@/components/status';
import { TankCard } from '@/components/tank-card';
import { OpenVariances } from '@/components/variance';
import { getJson, requireUser } from '@/lib/api';
import type {
  ReconciliationPage,
  RunningVariance,
  TankResponse,
  UserRole,
  VisitResponse,
  VisitStatus,
} from '@/lib/api-types';
import { formatDay, formatTime, lagosDay, lagosDayStart } from '@/lib/format';

/** Work that waits for this role, or where a customer starts. */
const LINKS: Record<UserRole, [href: string, title: string][]> = {
  ADMIN: [],
  OPERATIONS: [
    ['/orders?status=PAID', 'Orders to approve'],
    ['/orders?status=APPROVED', 'Orders that need a truck'],
    ['/reconciliation/dip', 'Record a dip'],
  ],
  FINANCE: [['/orders?status=PENDING_PAYMENT', 'Payments to confirm']],
  CUSTOMER: [
    ['/orders/new', 'Place an order'],
    ['/orders', 'Your orders'],
  ],
};

export default async function HomePage() {
  const user = await requireUser();
  const links = LINKS[user.role];

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user.name}</h1>
      <p className="mt-2 text-slate-700">
        {user.role === 'CUSTOMER'
          ? 'Place orders and follow their progress.'
          : `${formatDay(new Date().toISOString())}. Times are Africa/Lagos.`}
      </p>
      {links.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-3">
          {links.map(([href, title]) => (
            <li key={href}>
              <Link href={href} className="button-secondary">
                {title}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {user.role !== 'CUSTOMER' && <Dashboard role={user.role} />}
    </>
  );
}

async function Dashboard({ role }: { role: UserRole }) {
  // The API keeps the schedule from Finance, who do not need it.
  const seesTrucks = role !== 'FINANCE';
  const today = lagosDay(Date.now());
  const day = new URLSearchParams({ from: lagosDayStart(today)!, to: lagosDayStart(today, 1)! });
  const [open, running, tanks, visits] = await Promise.all([
    getJson<ReconciliationPage>('/reconciliations?status=OPEN&limit=100'),
    getJson<RunningVariance[]>('/reconciliations/running-variance'),
    getJson<TankResponse[]>('/tanks'),
    seesTrucks ? getJson<VisitResponse[]>(`/visits?${day}`) : [],
  ]);

  return (
    <>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Open variances ({open.items.length})</h2>
        <OpenVariances rows={open.items} canClose={role === 'ADMIN'} />
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Tank levels</h2>
        <p className="mt-1 text-slate-700">
          The running variance is each tank’s total over its last 10 periods.
        </p>
        <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tanks
            .filter((tank) => tank.active)
            .map((tank) => (
              <TankCard
                key={tank.id}
                tank={tank}
                running={running.find((row) => row.tankId === tank.id)}
              />
            ))}
        </ul>
      </section>

      {seesTrucks && <Trucks visits={visits.filter((visit) => visit.status !== 'CANCELLED')} />}
    </>
  );
}

const STAGES: VisitStatus[] = ['SCHEDULED', 'ARRIVED', 'LOADING', 'LOADED', 'DISPATCHED'];

function Trucks({ visits }: { visits: VisitResponse[] }) {
  const counts = STAGES.map((status) => ({
    status,
    count: visits.filter((visit) => visit.status === status).length,
  })).filter(({ count }) => count > 0);
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Today’s trucks ({visits.length})</h2>
      {visits.length === 0 ? (
        <p className="mt-1 text-slate-700">No trucks are booked for today.</p>
      ) : (
        <>
          <p className="mt-1 text-slate-700">
            {counts
              .map(({ status, count }) => `${count} ${visitStatusLabel(status).toLowerCase()}`)
              .join(', ')}
            .
          </p>
          <ul className="card mt-3 divide-y divide-slate-200">
            {visits.map((visit) => (
              <li
                key={visit.id}
                className="relative grid grid-cols-[3.5rem_1fr_auto] items-center gap-x-3 p-4 focus-within:bg-slate-50 hover:bg-slate-50"
              >
                <time dateTime={visit.slotStart} className="font-semibold">
                  {formatTime(visit.slotStart)}
                </time>
                <span>
                  <Link
                    href={`/orders/${visit.orderId}`}
                    className="link after:absolute after:inset-0"
                  >
                    {visit.truck}
                  </Link>
                  <span className="block text-sm text-slate-700">
                    {visit.bay}, {visit.orderReference}
                  </span>
                </span>
                <VisitBadge status={visit.status} />
              </li>
            ))}
          </ul>
        </>
      )}
      <Link href="/schedule" className="link mt-3 inline-flex min-h-11 items-center">
        Full schedule
      </Link>
    </section>
  );
}
