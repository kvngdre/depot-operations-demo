import type { operations } from '@/lib/api-types';

type Query = NonNullable<operations['AuditController_list']['parameters']['query']>;

/** Turns "the list is missing an option the API knows" into a compile error. */
const all =
  <T extends string>() =>
  <const L extends readonly T[]>(list: [T] extends [L[number]] ? L : never): L =>
    list;

export const AUDIT_ACTIONS = all<NonNullable<Query['action']>>()([
  'user.created',
  'user.updated',
  'user.permissions_changed',
  'product.created',
  'product.updated',
  'tank.created',
  'tank.updated',
  'truck.created',
  'truck.updated',
  'order.placed',
  'order.payment_confirmed',
  'order.approved',
  'order.scheduled',
  'order.unscheduled',
  'order.fulfilled',
  'order.cancelled',
  'visit.scheduled',
  'visit.arrived',
  'visit.loading',
  'visit.loaded',
  'visit.dispatched',
  'visit.cancelled',
  'stock.moved',
  'receipt.corrected',
  'tank.dipped',
  'tank.dip_replaced',
  'reconciliation.closed',
]);

export const AUDIT_ENTITY_TYPES = all<NonNullable<Query['entityType']>>()([
  'user',
  'product',
  'tank',
  'truck',
  'order',
  'truck_visit',
  'stock_movement',
  'reconciliation',
]);
