import { RuleViolation } from '../common/api-error';
import type { orderStatus, visitStatus } from '../db/schema';

export type OrderStatus = (typeof orderStatus.enumValues)[number];
export type VisitStatus = (typeof visitStatus.enumValues)[number];

/** Where each status may go next. Anything not listed is refused. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ['PAID', 'CANCELLED'],
  PAID: ['APPROVED', 'CANCELLED'],
  APPROVED: ['SCHEDULED', 'CANCELLED'],
  // Back to APPROVED when the truck visit is cancelled and the order needs a new one.
  SCHEDULED: ['FULFILLED', 'APPROVED', 'CANCELLED'],
  FULFILLED: [],
  CANCELLED: [],
};

export const VISIT_TRANSITIONS: Record<VisitStatus, readonly VisitStatus[]> = {
  SCHEDULED: ['ARRIVED', 'CANCELLED'],
  ARRIVED: ['LOADING', 'CANCELLED'],
  LOADING: ['LOADED'],
  LOADED: ['DISPATCHED'],
  DISPATCHED: [],
  CANCELLED: [],
};

/** These sentences reach the screen, so they say what is true now and what that prevents. */
const ORDER_IS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'is still waiting for payment',
  PAID: 'is paid but not yet approved',
  APPROVED: 'is already approved',
  SCHEDULED: 'already has a truck booked',
  FULFILLED: 'has already been fulfilled',
  CANCELLED: 'has been cancelled',
};
const ORDER_CANNOT: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'it cannot go back to waiting for payment',
  PAID: 'its payment cannot be confirmed',
  APPROVED: 'it cannot be approved',
  SCHEDULED: 'a truck cannot be booked for it',
  FULFILLED: 'it cannot be fulfilled',
  CANCELLED: 'it cannot be cancelled',
};
const TRUCK_IS: Record<VisitStatus, string> = {
  SCHEDULED: 'The truck has not arrived yet',
  ARRIVED: 'The truck has arrived but has not started loading',
  LOADING: 'The truck is already loading',
  LOADED: 'The truck is already loaded',
  DISPATCHED: 'The truck has already left',
  CANCELLED: 'This truck visit has been cancelled',
};
const TRUCK_CANNOT: Record<VisitStatus, string> = {
  SCHEDULED: 'it cannot be booked again',
  ARRIVED: 'its arrival cannot be recorded',
  LOADING: 'loading cannot start',
  LOADED: 'a load cannot be recorded',
  DISPATCHED: 'it cannot be dispatched',
  CANCELLED: 'this can no longer be cancelled',
};

export function requireOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (ORDER_TRANSITIONS[from].includes(to)) return;
  refuse(`This order ${ORDER_IS[from]}, so ${ORDER_CANNOT[to]}.`);
}

export function requireVisitTransition(from: VisitStatus, to: VisitStatus): void {
  if (VISIT_TRANSITIONS[from].includes(to)) return;
  refuse(`${TRUCK_IS[from]}, so ${TRUCK_CANNOT[to]}.`);
}

function refuse(message: string): never {
  throw new RuleViolation('INVALID_TRANSITION', message);
}
