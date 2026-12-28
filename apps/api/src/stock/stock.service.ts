import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gte, ne, sql, sum } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { RuleViolation } from '../common/api-error';
import { lagosTime } from '../common/lagos-time';
import { litres } from '../common/litres';
import type { ReadCommittedTransaction } from '../db/read-committed';
import {
  type movementType,
  orders,
  reconciliations,
  stockMovements,
  tanks,
  truckVisits,
} from '../db/schema';

export type Tank = typeof tanks.$inferSelect;
export type Movement = typeof stockMovements.$inferSelect;
export type Dip = typeof reconciliations.$inferSelect;
type MovementType = (typeof movementType.enumValues)[number];

/** A tank's stock at one moment. Only accurate while the tank is locked. */
export interface Balance {
  /** The ledger total. */
  book: number;
  /** Promised to trucks that are loading now. */
  reserved: number;
  /** Litres that dips say are missing, and that Admin has not approved yet. */
  shortage: number;
  /** Litres that dips found beyond the ledger, and that Admin has not approved yet. */
  surplus: number;
}

interface NewMovement {
  type: MovementType;
  litres: number;
  occurredAt?: Date;
  visitId?: string;
  reconciliationId?: string;
  relatesToId?: number;
  countedByDipId?: string;
  reference?: string | null;
  reason?: string | null;
}

/**
 * The only place that writes stock movements. Every caller locks the tank row before it reads the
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
   * The database's clock, read after the lock was granted. `now()` would be the time the
   * transaction began, which can be before something that finished while this one waited.
   */
  async clock(tx: ReadCommittedTransaction): Promise<Date> {
    const { rows } = await tx.execute<{ ms: string }>(
      sql`select floor(extract(epoch from clock_timestamp()) * 1000)::text as ms`,
    );
    return new Date(Number(rows[0]!.ms));
  }

  /** The tank must be locked. Each figure needs a statement of its own, after the lock. */
  async balance(
    tx: ReadCommittedTransaction,
    tankId: string,
    exceptVisitId?: string,
  ): Promise<Balance> {
    const [open] = await tx
      .select({
        shortage: sum(sql`greatest(-${reconciliations.varianceLitres}, 0)`),
        surplus: sum(sql`greatest(${reconciliations.varianceLitres}, 0)`),
      })
      .from(reconciliations)
      .where(and(eq(reconciliations.tankId, tankId), eq(reconciliations.status, 'OPEN')));
    return {
      book: await this.bookStock(tx, tankId),
      reserved: await this.reservedLitres(tx, tankId, exceptVisitId),
      shortage: Number(open?.shortage ?? 0),
      surplus: Number(open?.surplus ?? 0),
    };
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
    requireStock(tank, available(await this.balance(tx, tank.id, visit.id)), needed);
  }

  /**
   * Records a completed load. This check ignores other reservations on purpose. If stock ever fell
   * short for two trucks already loading, counting each other's reservation would refuse both of
   * them for ever.
   */
  async recordLoading(
    tx: ReadCommittedTransaction,
    load: { visitId: string; tankId: string; litres: number; orderReference: string },
    actorId: string,
  ): Promise<void> {
    const tank = await this.lockTank(tx, load.tankId);
    requireStock(tank, await this.bookStock(tx, tank.id), load.litres);
    await this.post(
      tx,
      tank,
      { type: 'LOADING', litres: -load.litres, visitId: load.visitId },
      actorId,
      { order: load.orderReference },
    );
  }

  /** Adds one movement and its audit entry. The tank must be locked, and the rules checked. */
  async post(
    tx: ReadCommittedTransaction,
    tank: Tank,
    movement: NewMovement,
    actorId: string,
    audited: Record<string, unknown> = {},
  ): Promise<Movement> {
    const enteredAt = await this.clock(tx);
    const [row] = await tx
      .insert(stockMovements)
      .values({
        ...movement,
        tankId: tank.id,
        recordedBy: actorId,
        occurredAt: movement.occurredAt ?? enteredAt,
        enteredAt,
      })
      .returning();
    const { type, reference, reason, occurredAt, relatesToId } = movement;
    await this.audit.record(tx, {
      actorId,
      action: 'stock.moved',
      entityType: 'stock_movement',
      entityId: String(row!.id),
      after: {
        type,
        litres: movement.litres,
        tank: tank.code,
        ...(occurredAt && { occurredAt: occurredAt.toISOString() }),
        ...(reference && { reference }),
        ...(reason && { reason }),
        ...(relatesToId && { relatesTo: `#${relatesToId}` }),
        ...audited,
      },
    });
    return row!;
  }

  /** Only accurate while the tank is locked, and only as a statement of its own. */
  async bookStock(tx: ReadCommittedTransaction, tankId: string): Promise<number> {
    const [row] = await tx
      .select({ litres: sum(stockMovements.litres) })
      .from(stockMovements)
      .where(eq(stockMovements.tankId, tankId));
    return Number(row?.litres ?? 0);
  }

  /** The latest reading that still stands. */
  async latestDip(tx: ReadCommittedTransaction, tankId: string): Promise<Dip | undefined> {
    const [dip] = await tx
      .select()
      .from(reconciliations)
      .where(and(eq(reconciliations.tankId, tankId), ne(reconciliations.status, 'REPLACED')))
      .orderBy(desc(reconciliations.dippedAt))
      .limit(1);
    return dip;
  }

  /** Standing readings whose period includes this movement or a later one, oldest first. */
  dipsFrom(tx: ReadCommittedTransaction, tankId: string, movementId: number): Promise<Dip[]> {
    return tx
      .select()
      .from(reconciliations)
      .where(
        and(
          eq(reconciliations.tankId, tankId),
          ne(reconciliations.status, 'REPLACED'),
          gte(reconciliations.throughMovementId, movementId),
        ),
      )
      .orderBy(reconciliations.dippedAt)
      .limit(1);
  }

  /**
   * Checks the time of an event, and finds the dip that had already measured it, if any: the first
   * one taken at or after that moment.
   */
  async dipThatCounted(
    tx: ReadCommittedTransaction,
    tank: Tank,
    occurredAt: Date,
  ): Promise<Dip | undefined> {
    if (occurredAt > (await this.clock(tx))) {
      throw new RuleViolation('EVENT_IN_FUTURE', 'The time of the event cannot be in the future.');
    }
    const [opening] = await tx
      .select({ at: stockMovements.occurredAt })
      .from(stockMovements)
      .where(and(eq(stockMovements.tankId, tank.id), eq(stockMovements.type, 'OPENING')));
    if (opening && occurredAt < opening.at) {
      throw new RuleViolation(
        'BEFORE_OPENING',
        `Records for ${tank.code} begin on ${lagosTime(opening.at)}, and its opening stock already includes anything before that.`,
      );
    }
    const [dip] = await tx
      .select()
      .from(reconciliations)
      .where(
        and(
          eq(reconciliations.tankId, tank.id),
          ne(reconciliations.status, 'REPLACED'),
          gte(reconciliations.dippedAt, occurredAt),
        ),
      )
      .orderBy(reconciliations.dippedAt)
      .limit(1);
    return dip;
  }

  /** Refuses to take out stock that is promised to loading trucks, or that a dip says is missing. */
  requireRemovable(tank: Tank, balance: Balance, removed: number): void {
    const { book, reserved, shortage } = balance;
    const most = Math.max(available(balance), 0);
    if (removed <= most) return;
    const held = [
      reserved > 0 && `${amount(reserved)} are reserved for trucks loading now`,
      shortage > 0 && `${amount(shortage)} are missing according to a dip waiting for approval`,
    ].filter(Boolean);
    throw new RuleViolation(
      'STOCK_NOT_AVAILABLE',
      `${tank.code} has ${litres(book)}${held.map((part) => `, and ${String(part)}`).join('')}. At most ${amount(most)} can be removed.`,
    );
  }

  /** Judged on the best estimate of what is really there, so an open variance is counted too. */
  requireRoom(tank: Tank, { book, shortage, surplus }: Balance, added: number): void {
    const room = tank.capacityLitres - (book - shortage + surplus);
    if (added <= room) return;
    throw new RuleViolation(
      'TANK_TOO_FULL',
      `${tank.code} has room for ${litres(Math.max(room, 0))}, and this would add ${amount(added)}.`,
    );
  }

  /** A dip only makes sense while nothing is flowing. The tank must be locked. */
  async requireNothingLoading(tx: ReadCommittedTransaction, tank: Tank): Promise<void> {
    if ((await this.reservedLitres(tx, tank.id)) > 0) {
      throw new RuleViolation(
        'TANK_LOADING',
        `A truck is loading from ${tank.code}. Record its load first, then dip the tank.`,
      );
    }
  }

  private async reservedLitres(
    tx: ReadCommittedTransaction,
    tankId: string,
    exceptVisitId?: string,
  ): Promise<number> {
    const [row] = await tx
      .select({ litres: sum(orders.volumeLitres) })
      .from(truckVisits)
      .innerJoin(orders, eq(orders.id, truckVisits.orderId))
      .where(
        and(
          eq(truckVisits.tankId, tankId),
          eq(truckVisits.status, 'LOADING'),
          exceptVisitId ? ne(truckVisits.id, exceptVisitId) : undefined,
        ),
      );
    return Number(row?.litres ?? 0);
  }
}

const amount = (value: number) => value.toLocaleString('en-GB');

/** An open shortage is held back, or trucks could be promised stock that a dip did not find. */
export const available = ({ book, reserved, shortage }: Balance) => book - reserved - shortage;

function requireStock(tank: Tank, stock: number, needed: number): void {
  if (needed > stock) {
    throw new RuleViolation(
      'INSUFFICIENT_STOCK',
      `${tank.code} has ${litres(Math.max(stock, 0))} available; this order needs ${amount(needed)}.`,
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
export const shortageLitres = sql<number>`(
  select coalesce(sum(greatest(-r.variance_litres, 0)), 0)::int
  from reconciliations r where r.tank_id = tanks.id and r.status = 'OPEN'
)`;
