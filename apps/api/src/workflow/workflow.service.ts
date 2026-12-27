import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import type { AuditAction } from '../audit/audit-actions';
import { AuditService } from '../audit/audit.service';
import type { Transaction } from '../db/client';
import { type orderEventType, orderEvents, orders, truckVisits } from '../db/schema';
import {
  ORDER_TRANSITIONS,
  type OrderStatus,
  requireTransition,
  VISIT_TRANSITIONS,
  type VisitStatus,
} from './transitions';

export type Order = typeof orders.$inferSelect;
export type Visit = typeof truckVisits.$inferSelect;
type EventType = (typeof orderEventType.enumValues)[number];

interface Move<S, Row> {
  to: S;
  actorId: string;
  action: AuditAction;
  /** Added to the timeline the customer sees. */
  event?: EventType;
  /** Other columns that change with the status. */
  set?: Partial<Row>;
  /** Other values worth keeping in the audit entry. */
  audited?: Record<string, unknown>;
}

/**
 * Every status change goes through here, so none can skip the transition rules, the audit log or
 * the customer's timeline. Rows are always locked in the same order: order first, then visit.
 */
@Injectable()
export class WorkflowService {
  constructor(private readonly audit: AuditService) {}

  /**
   * Pass `customerId` when a customer is asking. Another customer's order is then reported exactly
   * like one that does not exist.
   */
  async lockOrder(tx: Transaction, id: string, customerId?: string | null): Promise<Order> {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, id), customerId ? eq(orders.customerId, customerId) : undefined))
      .for('update');
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async lockVisit(tx: Transaction, id: string): Promise<{ order: Order; visit: Visit }> {
    // Read without a lock, only to learn which order to lock first. It never changes.
    const [found] = await tx
      .select({ orderId: truckVisits.orderId })
      .from(truckVisits)
      .where(eq(truckVisits.id, id));
    if (!found) throw new NotFoundException('Visit not found');
    const order = await this.lockOrder(tx, found.orderId);
    const [visit] = await tx.select().from(truckVisits).where(eq(truckVisits.id, id)).for('update');
    return { order, visit: visit! };
  }

  /** The order must already be locked. */
  async lockActiveVisit(tx: Transaction, orderId: string): Promise<Visit | undefined> {
    const [visit] = await tx
      .select()
      .from(truckVisits)
      .where(and(eq(truckVisits.orderId, orderId), ne(truckVisits.status, 'CANCELLED')))
      .for('update');
    return visit;
  }

  async moveOrder(tx: Transaction, order: Order, move: Move<OrderStatus, Order>): Promise<void> {
    requireTransition('order', ORDER_TRANSITIONS, order.status, move.to);
    await tx
      .update(orders)
      .set({ ...move.set, status: move.to })
      .where(eq(orders.id, order.id));
    await this.recordMove(tx, order.id, ['order', order.id], order.status, move);
  }

  async moveVisit(tx: Transaction, visit: Visit, move: Move<VisitStatus, Visit>): Promise<void> {
    requireTransition('visit', VISIT_TRANSITIONS, visit.status, move.to);
    await tx
      .update(truckVisits)
      .set({ ...move.set, status: move.to })
      .where(eq(truckVisits.id, visit.id));
    await this.recordMove(tx, visit.orderId, ['truck_visit', visit.id], visit.status, move);
  }

  private async recordMove(
    tx: Transaction,
    orderId: string,
    [entityType, entityId]: ['order' | 'truck_visit', string],
    from: string,
    { to, actorId, action, event, audited }: Move<string, unknown>,
  ): Promise<void> {
    await this.audit.record(tx, {
      actorId,
      action,
      entityType,
      entityId,
      before: { status: from },
      after: { status: to, ...audited },
    });
    if (event) await tx.insert(orderEvents).values({ orderId, type: event });
  }
}
