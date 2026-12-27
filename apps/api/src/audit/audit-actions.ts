/** Every action the audit log can hold. Adding one here also adds it to the API's filter. */
export const AUDIT_ACTIONS = [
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
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ENTITY_TYPES = [
  'user',
  'order',
  'truck_visit',
  'stock_movement',
  'reconciliation',
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
