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
  'order.placed',
  'order.payment_confirmed',
  'order.approved',
  'order.scheduled',
  'order.fulfilled',
  'order.cancelled',
  'visit.scheduled',
  'visit.arrived',
  'visit.loading',
  'visit.loaded',
  'visit.dispatched',
  'visit.cancelled',
  'stock.moved',
  'tank.dipped',
  'reconciliation.closed',
]);

export const AUDIT_ENTITY_TYPES = all<NonNullable<Query['entityType']>>()([
  'user',
  'order',
  'truck_visit',
  'stock_movement',
  'reconciliation',
]);
