/** Every action the audit log can hold. Adding one here also adds it to the API's filter. */
export const AUDIT_ACTIONS = [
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
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ENTITY_TYPES = [
  'user',
  'product',
  'tank',
  'truck',
  'order',
  'truck_visit',
  'stock_movement',
  'reconciliation',
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
