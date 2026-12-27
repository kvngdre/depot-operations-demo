import type { OrderStatus, UserRole, VisitStatus } from './api-types';

export type OrderAction =
  | 'confirm-payment'
  | 'approve'
  | 'schedule'
  | 'arrive'
  | 'start-loading'
  | 'record-loading'
  | 'dispatch'
  | 'cancel-visit'
  | 'cancel-order';

/**
 * Which buttons to show. This is only for convenience: the API checks every rule again, because
 * the order may have changed since the page loaded, and because a request can be made by hand.
 */
export function actionsFor(
  role: UserRole,
  order: OrderStatus,
  visit: VisitStatus | undefined,
): OrderAction[] {
  const cancellable =
    order === 'PENDING_PAYMENT' ||
    order === 'PAID' ||
    order === 'APPROVED' ||
    (order === 'SCHEDULED' && (visit === 'SCHEDULED' || visit === 'ARRIVED'));
  const cancel: OrderAction[] = cancellable ? ['cancel-order'] : [];

  switch (role) {
    case 'ADMIN':
      return [];
    case 'FINANCE':
      return order === 'PENDING_PAYMENT' ? ['confirm-payment'] : [];
    case 'CUSTOMER':
      return cancel;
    case 'OPERATIONS':
      return [...operationsStep(order, visit), ...cancel];
  }
}

function operationsStep(order: OrderStatus, visit: VisitStatus | undefined): OrderAction[] {
  if (order === 'PAID') return ['approve'];
  if (order === 'APPROVED') return ['schedule'];
  if (order !== 'SCHEDULED') return [];
  if (visit === 'SCHEDULED') return ['arrive', 'cancel-visit'];
  if (visit === 'ARRIVED') return ['start-loading', 'cancel-visit'];
  if (visit === 'LOADING') return ['record-loading'];
  if (visit === 'LOADED') return ['dispatch'];
  return [];
}

/** What happens next, for people who are waiting for someone else. */
export function nextStep(order: OrderStatus, visit: VisitStatus | undefined): string {
  if (order === 'PENDING_PAYMENT') return 'Finance confirms the payment.';
  if (order === 'PAID') return 'Operations approves the order.';
  if (order === 'APPROVED') return 'Operations books a truck.';
  if (order === 'FULFILLED') return 'Nothing more to do. The truck has left with the full order.';
  if (order === 'CANCELLED') return 'Nothing more to do. This order was cancelled.';
  if (visit === 'SCHEDULED') return 'The truck arrives at the depot.';
  if (visit === 'ARRIVED') return 'The truck starts loading.';
  if (visit === 'LOADING') return 'Operations records the loaded volume.';
  return 'The truck leaves the depot.';
}
