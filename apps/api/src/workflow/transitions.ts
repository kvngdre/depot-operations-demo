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

export function requireTransition<S extends string>(
  subject: 'order' | 'visit',
  allowed: Record<S, readonly S[]>,
  from: S,
  to: S,
): void {
  if (!allowed[from].includes(to)) {
    throw new RuleViolation('INVALID_TRANSITION', `This ${subject} is ${from} and cannot be ${to}`);
  }
}
