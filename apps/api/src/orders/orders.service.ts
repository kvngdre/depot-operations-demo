import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, lt, max, ne } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserData } from '../auth/auth.types';
import { RuleViolation } from '../common/api-error';
import { litres as formatLitres } from '../common/litres';
import type { Database, Transaction } from '../db/client';
import { DB } from '../db/database.module';
import { readCommitted } from '../db/read-committed';
import { bays, customers, orderEvents, orders, products, trucks, truckVisits } from '../db/schema';
import { type Order, WorkflowService } from '../workflow/workflow.service';
import type { OrderDetail, OrderPage, OrdersQuery, PlaceOrderRequest } from './orders.dto';

const summary = {
  id: orders.id,
  reference: orders.reference,
  customer: { id: customers.id, name: customers.name },
  product: { id: products.id, code: products.code, name: products.name },
  volumeLitres: orders.volumeLitres,
  status: orders.status,
  createdAt: orders.createdAt,
};

/**
 * The company a user is limited to, or undefined for staff. Every read and every customer action
 * uses it. The company comes from the session, so a request cannot choose it.
 */
function companyLimit(user: CurrentUserData): string | undefined {
  if (user.role !== 'CUSTOMER') return undefined;
  // The database requires it. If that ever failed, this must not fall back to seeing everything.
  if (!user.customerId) throw new Error('A customer user has no customer');
  return user.customerId;
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly workflow: WorkflowService,
  ) {}

  async list(user: CurrentUserData, query: OrdersQuery): Promise<OrderPage> {
    const company = companyLimit(user);
    const { status, customerId, cursor, limit } = query;
    const rows = await this.db
      .select({ ...summary, number: orders.number })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(
        and(
          // Combined with the filters, so no filter can widen what a customer sees.
          company ? eq(orders.customerId, company) : undefined,
          status && eq(orders.status, status),
          customerId ? eq(orders.customerId, customerId) : undefined,
          cursor ? lt(orders.number, cursor) : undefined,
        ),
      )
      .orderBy(desc(orders.number))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    return {
      items: page.map(({ number, ...item }) => item),
      nextCursor: rows.length > limit ? page.at(-1)!.number : null,
    };
  }

  async get(user: CurrentUserData, id: string): Promise<OrderDetail> {
    const company = companyLimit(user);
    const [order] = await this.db
      .select(summary)
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .innerJoin(products, eq(products.id, orders.productId))
      .where(and(eq(orders.id, id), company ? eq(orders.customerId, company) : undefined));
    // Same answer as an order that does not exist, so it does not reveal that this one does.
    if (!order) throw new NotFoundException('Order not found');

    const [visit] = await this.db
      .select({
        id: truckVisits.id,
        status: truckVisits.status,
        truck: trucks.registration,
        bay: bays.code,
        slotStart: truckVisits.slotStart,
        slotEnd: truckVisits.slotEnd,
        loadedLitres: truckVisits.loadedLitres,
      })
      .from(truckVisits)
      .innerJoin(trucks, eq(trucks.id, truckVisits.truckId))
      .innerJoin(bays, eq(bays.id, truckVisits.bayId))
      .where(and(eq(truckVisits.orderId, id), ne(truckVisits.status, 'CANCELLED')));
    const timeline = await this.db
      .select({ type: orderEvents.type, occurredAt: orderEvents.occurredAt })
      .from(orderEvents)
      .where(eq(orderEvents.orderId, id))
      .orderBy(asc(orderEvents.id));
    return { ...order, visit: visit ?? null, timeline };
  }

  async place(user: CurrentUserData, request: PlaceOrderRequest): Promise<OrderDetail> {
    const customerId = companyLimit(user);
    if (!customerId) throw new Error('Only customers place orders');
    const { productId, volumeLitres, requestId } = request;

    const id = await readCommitted(this.db, async (tx) => {
      const [product] = await tx.select().from(products).where(eq(products.id, productId));
      if (!product?.active) {
        throw new RuleViolation('PRODUCT_UNAVAILABLE', 'This product is not available.');
      }
      await this.requireTruckFor(tx, volumeLitres);

      const [order] = await tx
        .insert(orders)
        .values({ customerId, productId, volumeLitres, requestId, placedBy: user.id })
        // If the same form is being sent twice at once, this waits for the first to finish.
        .onConflictDoNothing({ target: [orders.customerId, orders.requestId] })
        .returning();
      if (!order) return this.alreadyPlaced(tx, customerId, request);
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'order.placed',
        entityType: 'order',
        entityId: order.id,
        after: {
          reference: order.reference,
          status: order.status,
          product: product.code,
          volumeLitres,
        },
      });
      await tx.insert(orderEvents).values({ orderId: order.id, type: 'PLACED' });
      return order.id;
    });
    return this.get(user, id);
  }

  confirmPayment(user: CurrentUserData, id: string): Promise<OrderDetail> {
    return this.change(user, id, (tx, order) =>
      this.workflow.moveOrder(tx, order, {
        to: 'PAID',
        actorId: user.id,
        action: 'order.payment_confirmed',
        event: 'PAYMENT_CONFIRMED',
        set: { paidAt: new Date(), paidBy: user.id },
      }),
    );
  }

  approve(user: CurrentUserData, id: string): Promise<OrderDetail> {
    return this.change(user, id, (tx, order) =>
      this.workflow.moveOrder(tx, order, {
        to: 'APPROVED',
        actorId: user.id,
        action: 'order.approved',
        event: 'APPROVED',
        set: { approvedAt: new Date(), approvedBy: user.id },
      }),
    );
  }

  /** Also cancels the truck visit, if there is one. Refused once loading has begun. */
  cancel(user: CurrentUserData, id: string): Promise<OrderDetail> {
    return this.change(user, id, async (tx, order) => {
      const cancelledAt = new Date();
      const visit = await this.workflow.lockActiveVisit(tx, order.id);
      if (visit) {
        await this.workflow.moveVisit(tx, visit, {
          to: 'CANCELLED',
          actorId: user.id,
          action: 'visit.cancelled',
          set: { cancelledAt },
        });
      }
      await this.workflow.moveOrder(tx, order, {
        to: 'CANCELLED',
        actorId: user.id,
        action: 'order.cancelled',
        event: 'CANCELLED',
        set: { cancelledAt },
      });
    });
  }

  private async change(
    user: CurrentUserData,
    id: string,
    work: (tx: Transaction, order: Order) => Promise<void>,
  ): Promise<OrderDetail> {
    await readCommitted(this.db, async (tx) => {
      await work(tx, await this.workflow.lockOrder(tx, id, companyLimit(user)));
    });
    return this.get(user, id);
  }

  /** The order this form already created, so sending it again is harmless. */
  private async alreadyPlaced(
    tx: Transaction,
    customerId: string,
    request: PlaceOrderRequest,
  ): Promise<string> {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.customerId, customerId), eq(orders.requestId, request.requestId!)));
    if (order!.productId !== request.productId || order!.volumeLitres !== request.volumeLitres) {
      throw new RuleViolation(
        'ALREADY_PLACED',
        `This form already placed ${order!.reference}. To place another order, open a new form.`,
      );
    }
    return order!.id;
  }

  /** One truck carries one order, so an order no truck can carry could never be delivered. */
  private async requireTruckFor(tx: Transaction, litres: number): Promise<void> {
    const [largest] = await tx
      .select({ litres: max(trucks.capacityLitres) })
      .from(trucks)
      .where(eq(trucks.active, true));
    const limit = largest?.litres ?? 0;
    if (litres > limit) {
      throw new RuleViolation(
        'ORDER_TOO_LARGE',
        `One order can be at most ${formatLitres(limit)}, the size of our largest truck.`,
      );
    }
  }
}
