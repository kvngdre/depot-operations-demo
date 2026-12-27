import { sql } from 'drizzle-orm';
import {
  check,
  index,
  bigint,
  integer,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { bays, products, tanks, trucks } from './catalogue';
import { createdAt, id, instant, updatedAt } from './columns';
import { customers, users } from './people';

export const orderStatus = pgEnum('order_status', [
  'PENDING_PAYMENT',
  'PAID',
  'APPROVED',
  'SCHEDULED',
  'FULFILLED',
  'CANCELLED',
]);

export const visitStatus = pgEnum('visit_status', [
  'SCHEDULED',
  'ARRIVED',
  'LOADING',
  'LOADED',
  'DISPATCHED',
  'CANCELLED',
]);

export const orderEventType = pgEnum('order_event_type', [
  'PLACED',
  'PAYMENT_CONFIRMED',
  'APPROVED',
  'TRUCK_SCHEDULED',
  'TRUCK_ARRIVED',
  'LOADING_STARTED',
  'LOADED',
  'DISPATCHED',
  'VISIT_CANCELLED',
  'CANCELLED',
]);

export const orders = pgTable(
  'orders',
  {
    id: id(),
    number: integer().notNull().generatedAlwaysAsIdentity({ startWith: 10001 }).unique(),
    reference: text()
      .notNull()
      .generatedAlwaysAs(sql`'ORD-' || number::text`),
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    volumeLitres: integer().notNull(),
    /** Chosen by the order form, so sending one form twice cannot create two orders. */
    requestId: uuid(),
    status: orderStatus().notNull().default('PENDING_PAYMENT'),
    placedBy: uuid()
      .notNull()
      .references(() => users.id),
    paidAt: instant(),
    paidBy: uuid().references(() => users.id),
    approvedAt: instant(),
    approvedBy: uuid().references(() => users.id),
    cancelledAt: instant(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('orders_volume_positive', sql`${t.volumeLitres} > 0`),
    check(
      'orders_paid_before_progress',
      sql`${t.status} in ('PENDING_PAYMENT', 'CANCELLED') or (${t.paidAt} is not null and ${t.paidBy} is not null)`,
    ),
    check(
      'orders_approved_before_scheduling',
      sql`${t.status} in ('PENDING_PAYMENT', 'PAID', 'CANCELLED') or (${t.approvedAt} is not null and ${t.approvedBy} is not null)`,
    ),
    unique('orders_one_per_request').on(t.customerId, t.requestId),
    index('orders_customer_idx').on(t.customerId, t.createdAt),
    index('orders_status_idx').on(t.status),
  ],
);

/**
 * One truck's booking to load one order. The no-overlap rules for bays and trucks are exclusion
 * constraints, which Drizzle cannot express: see migration 0001.
 */
export const truckVisits = pgTable(
  'truck_visits',
  {
    id: id(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    truckId: uuid()
      .notNull()
      .references(() => trucks.id),
    bayId: uuid()
      .notNull()
      .references(() => bays.id),
    tankId: uuid()
      .notNull()
      .references(() => tanks.id),
    slotStart: instant().notNull(),
    slotEnd: instant().notNull(),
    status: visitStatus().notNull().default('SCHEDULED'),
    loadedLitres: integer(),
    scheduledBy: uuid()
      .notNull()
      .references(() => users.id),
    arrivedAt: instant(),
    loadingStartedAt: instant(),
    loadedAt: instant(),
    dispatchedAt: instant(),
    cancelledAt: instant(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('truck_visits_slot_order', sql`${t.slotEnd} > ${t.slotStart}`),
    check(
      'truck_visits_loaded_volume',
      sql`(${t.status} in ('LOADED', 'DISPATCHED')) = (${t.loadedLitres} is not null) and coalesce(${t.loadedLitres}, 1) > 0`,
    ),
    uniqueIndex('truck_visits_one_active_per_order')
      .on(t.orderId)
      .where(sql`${t.status} <> 'CANCELLED'`),
    // Covers late running: a truck still in the bay blocks the next one, whatever the slots say.
    uniqueIndex('truck_visits_one_loading_per_bay')
      .on(t.bayId)
      .where(sql`${t.status} in ('LOADING', 'LOADED')`),
    index('truck_visits_slot_idx').on(t.slotStart),
  ],
);

/** Append-only timeline shown to the customer. It never names staff. */
export const orderEvents = pgTable(
  'order_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    type: orderEventType().notNull(),
    occurredAt: instant().notNull().defaultNow(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId, t.id)],
);
