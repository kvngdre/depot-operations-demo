import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, ne, sql, sum } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { RuleViolation } from '../common/api-error';
import { litres } from '../common/litres';
import type { ReadCommittedTransaction } from '../db/read-committed';
import { orders, stockMovements, tanks, truckVisits } from '../db/schema';

type Tank = typeof tanks.$inferSelect;

/**
 * The only place that writes stock movements. Every method locks the tank row before it reads the
 * total, so work on one tank happens one request at a time. See docs/adr/0006.
 *
 * Callers must already hold their order and visit locks: the order is order, visit, tank.
 */
@Injectable()
export class StockService {
  constructor(private readonly audit: AuditService) {}

  async lockTank(tx: ReadCommittedTransaction, tankId: string): Promise<Tank> {
    const [tank] = await tx.select().from(tanks).where(eq(tanks.id, tankId)).for('update');
    if (!tank) throw new NotFoundException('Tank not found');
    return tank;
  }

  /**
   * Refuses unless the tank can supply this visit as well as every other visit already loading from
   * it. The caller then marks the visit LOADING in the same transaction, and that status is itself
   * the reservation: there is no separate record to fall out of step.
   */
  async checkCanStartLoading(
    tx: ReadCommittedTransaction,
    visit: { id: string; tankId: string },
    needed: number,
  ): Promise<void> {
    const tank = await this.lockTank(tx, visit.tankId);
    const book = await this.bookStock(tx, tank.id);
    const reserved = await this.reservedByOthers(tx, tank.id, visit.id);
    requireStock(tank, book - reserved, needed);
  }

  /**
   * Records a completed load. This check ignores other reservations on purpose. If an adjustment
   * left too little for two trucks already loading, counting each other's reservation would refuse
   * both of them for ever.
   */
  async recordLoading(
    tx: ReadCommittedTransaction,
    load: { visitId: string; tankId: string; litres: number; orderReference: string },
    actorId: string,
  ): Promise<void> {
    const tank = await this.lockTank(tx, load.tankId);
    requireStock(tank, await this.bookStock(tx, tank.id), load.litres);

    const [movement] = await tx
      .insert(stockMovements)
      .values({
        tankId: tank.id,
        type: 'LOADING',
        litres: -load.litres,
        visitId: load.visitId,
        recordedBy: actorId,
      })
      .returning({ id: stockMovements.id });
    await this.audit.record(tx, {
      actorId,
      action: 'stock.moved',
      entityType: 'stock_movement',
      entityId: String(movement!.id),
      after: {
        type: 'LOADING',
        litres: -load.litres,
        tank: tank.code,
        order: load.orderReference,
      },
    });
  }

  /** Only accurate while the tank is locked, and only as a statement of its own. */
  async bookStock(tx: ReadCommittedTransaction, tankId: string): Promise<number> {
    const [row] = await tx
      .select({ litres: sum(stockMovements.litres) })
      .from(stockMovements)
      .where(eq(stockMovements.tankId, tankId));
    return Number(row?.litres ?? 0);
  }

  private async reservedByOthers(tx: ReadCommittedTransaction, tankId: string, visitId: string) {
    const [row] = await tx
      .select({ litres: sum(orders.volumeLitres) })
      .from(truckVisits)
      .innerJoin(orders, eq(orders.id, truckVisits.orderId))
      .where(
        and(
          eq(truckVisits.tankId, tankId),
          eq(truckVisits.status, 'LOADING'),
          ne(truckVisits.id, visitId),
        ),
      );
    return Number(row?.litres ?? 0);
  }
}

function requireStock(tank: Tank, available: number, needed: number): void {
  if (needed > available) {
    throw new RuleViolation(
      'INSUFFICIENT_STOCK',
      `${tank.code} has ${litres(Math.max(available, 0))} available; this order needs ${needed.toLocaleString('en-GB')}.`,
    );
  }
}

/** For display. A total shown on screen may be out of date a moment later, so never decide on it. */
export const bookLitres = sql<number>`(
  select coalesce(sum(m.litres), 0)::int from stock_movements m where m.tank_id = tanks.id
)`;
export const reservedLitres = sql<number>`(
  select coalesce(sum(o.volume_litres), 0)::int
  from truck_visits v join orders o on o.id = v.order_id
  where v.tank_id = tanks.id and v.status = 'LOADING'
)`;
