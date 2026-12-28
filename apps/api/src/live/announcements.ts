import { sql } from 'drizzle-orm';
import type { AuditEntityType } from '../audit/audit-actions';
import type { CurrentUserData } from '../auth/auth.types';
import type { Transaction } from '../db/client';

export const CHANNEL = 'changes';

/** What PostgreSQL passes to the API. Browsers are only ever sent the `changed` part. */
export type Announcement =
  { changed: 'orders'; customerId: string } | { changed: 'stock' } | { changed: 'everything' };

/**
 * Sends word of a change to every running API. PostgreSQL holds it back until the transaction
 * commits and drops it if the transaction fails, so nobody hears about a change that never happened.
 */
export async function announce(
  tx: Transaction,
  entityType: AuditEntityType,
  entityId: string,
): Promise<void> {
  switch (entityType) {
    case 'order':
      return notify(
        tx,
        ordersChanged(sql`(select customer_id from orders where id = ${entityId})`),
      );
    case 'truck_visit':
      return notify(
        tx,
        ordersChanged(sql`(
          select customer_id from truck_visits
          join orders on orders.id = truck_visits.order_id
          where truck_visits.id = ${entityId})`),
      );
    case 'tank':
    case 'stock_movement':
    case 'reconciliation':
      return notify(tx, sql`json_build_object('changed', 'stock')`);
    case 'user':
    case 'product':
    case 'truck':
      // No screen shows changes to these as they happen.
      return;
  }
}

export const announceReset = (tx: Transaction) =>
  notify(tx, sql`json_build_object('changed', 'everything')`);

const ordersChanged = (customerId: ReturnType<typeof sql>) =>
  sql`json_build_object('changed', 'orders', 'customerId', ${customerId})`;

async function notify(tx: Transaction, message: ReturnType<typeof sql>): Promise<void> {
  await tx.execute(sql`select pg_notify(${CHANNEL}, ${message}::text)`);
}

/** Customers hear only about their own company's orders, and never about stock. */
export function mayHear(
  user: Pick<CurrentUserData, 'role' | 'customerId'>,
  announcement: Announcement,
): boolean {
  if (user.role !== 'CUSTOMER' || announcement.changed === 'everything') return true;
  return announcement.changed === 'orders' && announcement.customerId === user.customerId;
}
