import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { OrderBadge, VisitBadge } from '@/components/status';
import { callApi, getJson, requireUser } from '@/lib/api';
import type {
  BayResponse,
  OrderDetail,
  OrderEventType,
  TankResponse,
  TruckResponse,
  VisitResponse,
} from '@/lib/api-types';
import { formatDateTime, formatLitres, formatTime, lagosDay } from '@/lib/format';
import { actionsFor, nextStep } from '@/lib/order-actions';
import { OrderActions, type ScheduleOptions } from './order-actions';

export const metadata: Metadata = { title: 'Order' };

const EVENTS: Record<OrderEventType, string> = {
  PLACED: 'Order placed',
  PAYMENT_CONFIRMED: 'Payment confirmed',
  APPROVED: 'Order approved',
  TRUCK_SCHEDULED: 'Truck booked',
  TRUCK_ARRIVED: 'Truck arrived',
  LOADING_STARTED: 'Loading started',
  LOADED: 'Truck loaded',
  DISPATCHED: 'Truck left the depot',
  VISIT_CANCELLED: 'Truck booking cancelled',
  CANCELLED: 'Order cancelled',
};

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  const user = await requireUser();
  const order = await getOrder((await params).id);
  const { visit } = order;
  const actions = actionsFor(user.role, order.status, visit?.status);
  const [options, tank] = await Promise.all([
    actions.includes('schedule') ? scheduleOptions(order) : undefined,
    user.role === 'OPERATIONS' || user.role === 'ADMIN' ? tankOf(order) : undefined,
  ]);

  return (
    <>
      <Link href="/orders" className="link inline-flex min-h-11 items-center">
        All orders
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{order.reference}</h1>
        <OrderBadge status={order.status} />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Section title="Next step">
            <p className="text-slate-700">{nextStep(order.status, visit?.status)}</p>
            <OrderActions
              actions={actions}
              order={order}
              options={options}
              today={lagosDay(Date.now())}
            />
          </Section>
          <Section title="Order">
            <Details
              rows={[
                ['Customer', order.customer.name],
                ['Product', order.product.name],
                ['Volume', formatLitres(order.volumeLitres)],
                ['Placed', formatDateTime(order.createdAt)],
              ]}
            />
          </Section>
          {visit && (
            <Section title="Truck" badge={<VisitBadge status={visit.status} />}>
              <Details
                rows={[
                  ['Truck', visit.truck],
                  ['Bay', visit.bay],
                  ['Slot', `${formatDateTime(visit.slotStart)} to ${formatTime(visit.slotEnd)}`],
                  ...(tank ? ([['Tank', tank]] as const) : []),
                  ...(visit.loadedLitres
                    ? ([['Loaded', formatLitres(visit.loadedLitres)]] as const)
                    : []),
                ]}
              />
            </Section>
          )}
        </div>

        <Section title="Progress">
          <ol className="space-y-4 border-l-2 border-slate-200 pl-5">
            {order.timeline.map((event, i) => (
              <li key={i} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 -left-[1.69rem] size-3 rounded-full bg-sky-800"
                />
                <div className="font-medium">{EVENTS[event.type]}</div>
                <time dateTime={event.occurredAt} className="text-sm text-slate-600">
                  {formatDateTime(event.occurredAt)}
                </time>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-slate-600">Times are Africa/Lagos.</p>
        </Section>
      </div>
    </>
  );
}

function Section(props: { title: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{props.title}</h2>
        {props.badge}
      </div>
      {props.children}
    </section>
  );
}

function Details({ rows }: { rows: (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-slate-600">{name}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

async function getOrder(id: string): Promise<OrderDetail> {
  const response = await callApi(`/orders/${encodeURIComponent(id)}`);
  if (response.status === 401) redirect('/login');
  // 400 means the address is not an id. Another customer's order is a 404, like a missing one.
  if (response.status === 400 || response.status === 404) notFound();
  if (!response.ok) throw new Error(`Order failed with status ${response.status}`);
  return (await response.json()) as OrderDetail;
}

async function scheduleOptions(order: OrderDetail): Promise<ScheduleOptions> {
  const [trucks, bays, tanks] = await Promise.all([
    getJson<TruckResponse[]>('/trucks'),
    getJson<BayResponse[]>('/bays'),
    getJson<TankResponse[]>('/tanks'),
  ]);
  return {
    trucks: trucks.filter((item) => item.active && item.capacityLitres >= order.volumeLitres),
    bays: bays.filter((item) => item.active),
    tanks: tanks.filter((item) => item.active && item.productId === order.product.id),
  };
}

/** The order leaves the tank out because customers see it too, so staff get it from the schedule. */
async function tankOf({ visit }: OrderDetail): Promise<string | undefined> {
  if (!visit) return undefined;
  const slot = new URLSearchParams({ from: visit.slotStart, to: visit.slotEnd });
  const visits = await getJson<VisitResponse[]>(`/visits?${slot}`);
  return visits.find((item) => item.id === visit.id)?.tank;
}
