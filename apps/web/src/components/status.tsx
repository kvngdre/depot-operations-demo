import type { OrderStatus, ReconciliationStatus, VisitStatus } from '@/lib/api-types';

const NEUTRAL = 'bg-slate-100 text-slate-800';
const WAITING = 'bg-amber-100 text-amber-950';
const ACTIVE = 'bg-sky-100 text-sky-950';
const DONE = 'bg-emerald-100 text-emerald-950';

const ORDER: Record<OrderStatus, [label: string, style: string]> = {
  PENDING_PAYMENT: ['Waiting for payment', WAITING],
  PAID: ['Paid', WAITING],
  APPROVED: ['Approved', WAITING],
  SCHEDULED: ['Truck booked', ACTIVE],
  FULFILLED: ['Fulfilled', DONE],
  CANCELLED: ['Cancelled', NEUTRAL],
};
const VISIT: Record<VisitStatus, [label: string, style: string]> = {
  SCHEDULED: ['Not arrived', NEUTRAL],
  ARRIVED: ['Arrived', WAITING],
  LOADING: ['Loading', ACTIVE],
  LOADED: ['Loaded', ACTIVE],
  DISPATCHED: ['Dispatched', DONE],
  CANCELLED: ['Cancelled', NEUTRAL],
};
const RECONCILIATION: Record<ReconciliationStatus, [label: string, style: string]> = {
  OPEN: ['Waiting for Admin', WAITING],
  CLOSED: ['Closed', DONE],
  REPLACED: ['Replaced', NEUTRAL],
};
export const ORDER_STATUSES = Object.keys(ORDER) as OrderStatus[];
export const orderStatusLabel = (status: OrderStatus) => ORDER[status][0];

export const OrderBadge = ({ status }: { status: OrderStatus }) => <Badge is={ORDER[status]} />;
export const visitStatusLabel = (status: VisitStatus) => VISIT[status][0];
export const ReconciliationBadge = ({ status }: { status: ReconciliationStatus }) => (
  <Badge is={RECONCILIATION[status]} />
);
export const VisitBadge = ({ status }: { status: VisitStatus }) => <Badge is={VISIT[status]} />;

function Badge({ is: [label, style] }: { is: [string, string] }) {
  return (
    <span className={`inline-block rounded-full px-3 py-0.5 text-sm font-medium ${style}`}>
      {label}
    </span>
  );
}
