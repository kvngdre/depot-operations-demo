import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, inArray, lt, type SQL } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { RuleViolation } from '../common/api-error';
import { explainConstraints } from '../common/constraint-errors';
import { litres } from '../common/litres';
import type { Database } from '../db/client';
import { DB } from '../db/database.module';
import { type ReadCommittedTransaction, readCommitted } from '../db/read-committed';
import { bays, customers, orders, products, tanks, trucks, truckVisits } from '../db/schema';
import { StockService } from '../stock/stock.service';
import { type Order, type Visit, WorkflowService } from '../workflow/workflow.service';
import type { ScheduleVisitRequest, VisitResponse, VisitsQuery } from './visits.dto';

export const SLOT_MS = 60 * 60_000;
const MAX_LISTED = 500;

const CONFLICTS: Parameters<typeof explainConstraints>[0] = {
  truck_visits_bay_no_overlap: [
    'BAY_TAKEN',
    'This bay is already booked at that time. Choose another bay or time.',
  ],
  truck_visits_truck_no_overlap: [
    'TRUCK_TAKEN',
    'This truck is already booked at that time. Choose another truck or time.',
  ],
  truck_visits_one_loading_per_bay: ['BAY_OCCUPIED', 'Another truck is still in this bay.'],
};

@Injectable()
export class VisitsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly workflow: WorkflowService,
    private readonly stock: StockService,
  ) {}

  list({ from, to }: VisitsQuery): Promise<VisitResponse[]> {
    return this.select(
      and(from && gt(truckVisits.slotEnd, from), to && lt(truckVisits.slotStart, to)),
    );
  }

  async schedule(actorId: string, request: ScheduleVisitRequest): Promise<VisitResponse> {
    const slotStart = new Date(request.slotStart);
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(request.slotStart)) {
      throw new BadRequestException('slotStart must include a time zone, such as Z or +01:00');
    }
    if (slotStart.getTime() <= Date.now()) {
      throw new RuleViolation('SLOT_IN_PAST', 'The slot must start in the future.');
    }

    const id = await this.run(async (tx) => {
      const order = await this.workflow.lockOrder(tx, request.orderId);
      // Locking the truck and bay makes simultaneous bookings queue. The constraints would still
      // stop a clash, but two inserts checking each other can end in a deadlock error instead.
      const [truck] = await tx
        .select()
        .from(trucks)
        .where(eq(trucks.id, request.truckId))
        .for('no key update');
      const [bay] = await tx
        .select()
        .from(bays)
        .where(eq(bays.id, request.bayId))
        .for('no key update');
      const [tank] = await tx.select().from(tanks).where(eq(tanks.id, request.tankId)).for('share');

      if (!truck?.active) throw new RuleViolation('TRUCK_UNAVAILABLE', 'This truck is not in use.');
      if (!bay?.active) throw new RuleViolation('BAY_UNAVAILABLE', 'This bay is not in use.');
      if (!tank?.active) throw new RuleViolation('TANK_UNAVAILABLE', 'This tank is not in use.');
      if (tank.productId !== order.productId) {
        throw new RuleViolation('WRONG_PRODUCT', 'This tank holds a different product.');
      }
      requireCapacity(truck, order);

      const slotEnd = new Date(slotStart.getTime() + SLOT_MS);
      await this.workflow.moveOrder(tx, order, {
        to: 'SCHEDULED',
        actorId,
        action: 'order.scheduled',
        event: 'TRUCK_SCHEDULED',
      });
      const [visit] = await tx
        .insert(truckVisits)
        .values({
          orderId: order.id,
          truckId: truck.id,
          bayId: bay.id,
          tankId: tank.id,
          slotStart,
          slotEnd,
          scheduledBy: actorId,
        })
        .returning();
      await this.audit.record(tx, {
        actorId,
        action: 'visit.scheduled',
        entityType: 'truck_visit',
        entityId: visit!.id,
        after: {
          status: 'SCHEDULED',
          order: order.reference,
          truck: truck.registration,
          bay: bay.code,
          tank: tank.code,
          slotStart: slotStart.toISOString(),
        },
      });
      return visit!.id;
    });
    return this.get(id);
  }

  /** Trucks may arrive before or after their slot. */
  arrive(actorId: string, id: string): Promise<VisitResponse> {
    return this.change(id, (tx, { visit }) =>
      this.workflow.moveVisit(tx, visit, {
        to: 'ARRIVED',
        actorId,
        action: 'visit.arrived',
        event: 'TRUCK_ARRIVED',
        set: { arrivedAt: new Date() },
      }),
    );
  }

  /**
   * Reserves the order's volume. Payment needs no check of its own: a visit exists only for a
   * SCHEDULED order, and the database refuses that status without a recorded payment.
   */
  startLoading(actorId: string, id: string): Promise<VisitResponse> {
    return this.change(id, async (tx, { order, visit }) => {
      // Locks the tank until this transaction ends, so the reservation below is seen by the next.
      if (visit.status === 'ARRIVED') {
        await this.requireFreeBay(tx, visit);
        await this.stock.checkCanStartLoading(tx, visit, order.volumeLitres);
      }
      await this.workflow.moveVisit(tx, visit, {
        to: 'LOADING',
        actorId,
        action: 'visit.loading',
        event: 'LOADING_STARTED',
        set: { loadingStartedAt: new Date() },
      });
    });
  }

  recordLoading(actorId: string, id: string, loadedLitres: number): Promise<VisitResponse> {
    return this.change(id, async (tx, { order, visit }) => {
      await this.workflow.moveVisit(tx, visit, {
        to: 'LOADED',
        actorId,
        action: 'visit.loaded',
        event: 'LOADED',
        set: { loadedAt: new Date(), loadedLitres },
        audited: { loadedLitres },
      });
      if (loadedLitres !== order.volumeLitres) {
        throw new RuleViolation(
          'VOLUME_MISMATCH',
          `The loaded volume must equal the ordered ${litres(order.volumeLitres)}.`,
        );
      }
      const [truck] = await tx.select().from(trucks).where(eq(trucks.id, visit.truckId));
      requireCapacity(truck!, order);
      await this.stock.recordLoading(
        tx,
        {
          visitId: visit.id,
          tankId: visit.tankId,
          litres: loadedLitres,
          orderReference: order.reference,
        },
        actorId,
      );
    });
  }

  dispatch(actorId: string, id: string): Promise<VisitResponse> {
    return this.change(id, async (tx, { order, visit }) => {
      await this.workflow.moveVisit(tx, visit, {
        to: 'DISPATCHED',
        actorId,
        action: 'visit.dispatched',
        event: 'DISPATCHED',
        set: { dispatchedAt: new Date() },
      });
      await this.workflow.moveOrder(tx, order, {
        to: 'FULFILLED',
        actorId,
        action: 'order.fulfilled',
      });
    });
  }

  /** The order goes back to APPROVED, so it can be given another truck. */
  cancel(actorId: string, id: string): Promise<VisitResponse> {
    return this.change(id, async (tx, { order, visit }) => {
      await this.workflow.moveVisit(tx, visit, {
        to: 'CANCELLED',
        actorId,
        action: 'visit.cancelled',
        event: 'VISIT_CANCELLED',
        set: { cancelledAt: new Date() },
      });
      await this.workflow.moveOrder(tx, order, {
        to: 'APPROVED',
        actorId,
        action: 'order.unscheduled',
      });
    });
  }

  /**
   * Names the truck in the way. The unique index still decides: it also catches a truck that takes
   * the bay after this check.
   */
  private async requireFreeBay(tx: ReadCommittedTransaction, { bayId }: Visit): Promise<void> {
    const [occupant] = await tx
      .select({ bay: bays.code, truck: trucks.registration, order: orders.reference })
      .from(truckVisits)
      .innerJoin(bays, eq(bays.id, truckVisits.bayId))
      .innerJoin(trucks, eq(trucks.id, truckVisits.truckId))
      .innerJoin(orders, eq(orders.id, truckVisits.orderId))
      .where(and(eq(truckVisits.bayId, bayId), inArray(truckVisits.status, ['LOADING', 'LOADED'])));
    if (occupant) {
      const { bay, truck, order } = occupant;
      throw new RuleViolation('BAY_OCCUPIED', `${bay} is still in use by ${truck} (${order}).`);
    }
  }

  private async change(
    id: string,
    work: (tx: ReadCommittedTransaction, rows: { order: Order; visit: Visit }) => Promise<void>,
  ): Promise<VisitResponse> {
    await this.run(async (tx) => work(tx, await this.workflow.lockVisit(tx, id)));
    return this.get(id);
  }

  private run<T>(work: (tx: ReadCommittedTransaction) => Promise<T>): Promise<T> {
    return explainConstraints(CONFLICTS, () => readCommitted(this.db, work));
  }

  private async get(id: string): Promise<VisitResponse> {
    return (await this.select(eq(truckVisits.id, id)))[0]!;
  }

  private select(where: SQL | undefined): Promise<VisitResponse[]> {
    return this.db
      .select({
        id: truckVisits.id,
        status: truckVisits.status,
        orderId: orders.id,
        orderReference: orders.reference,
        customer: customers.name,
        product: products.code,
        volumeLitres: orders.volumeLitres,
        truck: trucks.registration,
        bayId: bays.id,
        bay: bays.code,
        tank: tanks.code,
        slotStart: truckVisits.slotStart,
        slotEnd: truckVisits.slotEnd,
        loadedLitres: truckVisits.loadedLitres,
      })
      .from(truckVisits)
      .innerJoin(orders, eq(orders.id, truckVisits.orderId))
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .innerJoin(products, eq(products.id, orders.productId))
      .innerJoin(trucks, eq(trucks.id, truckVisits.truckId))
      .innerJoin(bays, eq(bays.id, truckVisits.bayId))
      .innerJoin(tanks, eq(tanks.id, truckVisits.tankId))
      .where(where)
      .orderBy(asc(truckVisits.slotStart), asc(bays.code))
      .limit(MAX_LISTED);
  }
}

function requireCapacity(truck: { registration: string; capacityLitres: number }, order: Order) {
  if (order.volumeLitres > truck.capacityLitres) {
    throw new RuleViolation(
      'TRUCK_TOO_SMALL',
      `${truck.registration} holds ${litres(truck.capacityLitres)}; this order needs ${order.volumeLitres.toLocaleString('en-GB')}.`,
    );
  }
}
