import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt, type SQL } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { RuleViolation } from '../common/api-error';
import { lagosTime } from '../common/lagos-time';
import type { Database } from '../db/client';
import { DB } from '../db/database.module';
import { type ReadCommittedTransaction, readCommitted } from '../db/read-committed';
import { orders, stockMovements, tanks, truckVisits, users } from '../db/schema';
import type {
  CorrectReceiptRequest,
  MovementPage,
  MovementResponse,
  MovementsQuery,
  RecordAdjustmentRequest,
  RecordReceiptRequest,
} from './movements.dto';
import { StockService, type Tank } from './stock.service';

/**
 * Receipts, their corrections, and adjustments. The rule behind all of them: a dip measures what is
 * really in the tank, so it has already counted everything that happened before it.
 * See docs/adr/0007.
 */
@Injectable()
export class MovementsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  async list({ tankId, cursor, limit }: MovementsQuery): Promise<MovementPage> {
    const rows = await this.select(
      and(
        tankId ? eq(stockMovements.tankId, tankId) : undefined,
        cursor ? lt(stockMovements.id, cursor) : undefined,
      ),
      desc(stockMovements.id),
      limit + 1,
    );
    const page = rows.slice(0, limit);
    const reversals = await this.db
      .select({ id: stockMovements.relatesToId })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.type, 'REVERSAL'),
          inArray(
            stockMovements.relatesToId,
            page.map((row) => row.id),
          ),
        ),
      );
    const reversed = new Set(reversals.map((row) => row.id));
    const items = page.map((row) => ({ ...row, reversed: reversed.has(row.id) }));
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }

  /** Returns every movement written: the receipt and, if it was late, its offset. */
  recordReceipt(actorId: string, request: RecordReceiptRequest): Promise<MovementResponse[]> {
    const { litres, reference } = request;
    const occurredAt = new Date(request.occurredAt);
    return this.write(request.tankId, async (tx, tank) => {
      if (!tank.active) throw new RuleViolation('TANK_UNAVAILABLE', 'This tank is not in use.');
      const dip = await this.stock.dipThatCounted(tx, tank, occurredAt);
      const receipt = { type: 'RECEIPT' as const, litres, reference, occurredAt };
      if (!dip) {
        this.stock.requireRoom(tank, await this.stock.balance(tx, tank.id), litres);
        return [(await this.stock.post(tx, tank, receipt, actorId)).id];
      }
      const late = await this.stock.post(tx, tank, { ...receipt, countedByDipId: dip.id }, actorId);
      return [late.id, await this.offset(tx, tank, late.id, dip.id, -litres, actorId)];
    });
  }

  /** The original stays. It is cancelled by a reversal, and the right figure is added beside it. */
  async correctReceipt(
    actorId: string,
    id: number,
    { litres, reason }: CorrectReceiptRequest,
  ): Promise<MovementResponse[]> {
    const [found] = await this.db
      .select({ tankId: stockMovements.tankId })
      .from(stockMovements)
      .where(and(eq(stockMovements.id, id), eq(stockMovements.type, 'RECEIPT')));
    if (!found) throw new NotFoundException('Receipt not found');

    return this.write(found.tankId, async (tx, tank) => {
      const [original] = await tx.select().from(stockMovements).where(eq(stockMovements.id, id));
      const { litres: wrong, reference, occurredAt } = original!;
      const [reversed] = await tx
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(and(eq(stockMovements.relatesToId, id), eq(stockMovements.type, 'REVERSAL')));
      if (reversed) {
        throw new RuleViolation('ALREADY_CORRECTED', 'This receipt has already been corrected.');
      }
      if (litres === wrong) {
        throw new RuleViolation('NO_CHANGE', 'The receipt already has this volume.');
      }

      const countedByDipId = original!.countedByDipId ?? (await this.dipCovering(tx, tank, id));
      const change = litres - wrong;
      if (!countedByDipId) {
        const balance = await this.stock.balance(tx, tank.id);
        if (change < 0) this.stock.requireRemovable(tank, balance, -change);
        else this.stock.requireRoom(tank, balance, change);
      }

      const shared = { reason, occurredAt, countedByDipId, relatesToId: id };
      const reversal = await this.stock.post(
        tx,
        tank,
        { ...shared, type: 'REVERSAL', litres: -wrong },
        actorId,
      );
      const written = [reversal.id];
      if (litres > 0) {
        const right = { ...shared, type: 'RECEIPT' as const, litres, reference };
        written.push((await this.stock.post(tx, tank, right, actorId)).id);
      }
      if (countedByDipId) {
        written.push(await this.offset(tx, tank, reversal.id, countedByDipId, -change, actorId));
      }
      await this.audit.record(tx, {
        actorId,
        action: 'receipt.corrected',
        entityType: 'stock_movement',
        entityId: String(id),
        before: { litres: wrong },
        after: { litres, reason },
      });
      return written;
    });
  }

  async recordAdjustment(
    actorId: string,
    request: RecordAdjustmentRequest,
  ): Promise<MovementResponse> {
    const { litres, reason } = request;
    const occurredAt = new Date(request.occurredAt);
    const [movement] = await this.write(request.tankId, async (tx, tank) => {
      const counted = await this.stock.dipThatCounted(tx, tank, occurredAt);
      if (counted) {
        // The latest dip is the one to name, because it is what the event must come after.
        const latest = (await this.stock.latestDip(tx, tank.id))!;
        throw new RuleViolation(
          'MEASURED_BY_DIP',
          `${tank.code} was last dipped on ${lagosTime(latest.dippedAt)}, and this happened before that. ` +
            'The dip already measured it, so recording it here would count it twice. ' +
            (counted.status === 'OPEN'
              ? `Explain it when closing the variance from ${lagosTime(counted.dippedAt)} instead.`
              : 'The stock is already right.'),
        );
      }
      const balance = await this.stock.balance(tx, tank.id);
      if (litres < 0) this.stock.requireRemovable(tank, balance, -litres);
      else this.stock.requireRoom(tank, balance, litres);
      const row = { type: 'ADJUSTMENT' as const, litres, reason, occurredAt };
      return [(await this.stock.post(tx, tank, row, actorId)).id];
    });
    return movement!;
  }

  /** Movements as the screens show them. */
  async select(where: SQL | undefined, order: SQL, limit?: number): Promise<MovementResponse[]> {
    const query = this.db
      .select({
        id: stockMovements.id,
        tankId: tanks.id,
        tank: tanks.code,
        type: stockMovements.type,
        litres: stockMovements.litres,
        occurredAt: stockMovements.occurredAt,
        enteredAt: stockMovements.enteredAt,
        recordedBy: users.name,
        reference: stockMovements.reference,
        reason: stockMovements.reason,
        orderReference: orders.reference,
        relatesToId: stockMovements.relatesToId,
        countedByDipId: stockMovements.countedByDipId,
      })
      .from(stockMovements)
      .innerJoin(tanks, eq(tanks.id, stockMovements.tankId))
      .innerJoin(users, eq(users.id, stockMovements.recordedBy))
      .leftJoin(truckVisits, eq(truckVisits.id, stockMovements.visitId))
      .leftJoin(orders, eq(orders.id, truckVisits.orderId))
      .where(where)
      .orderBy(order)
      .$dynamic();
    return limit === undefined ? query : query.limit(limit);
  }

  /** The dip whose period holds this movement, if that period has ended. */
  private async dipCovering(tx: ReadCommittedTransaction, tank: Tank, movementId: number) {
    const [dip] = await this.stock.dipsFrom(tx, tank.id, movementId);
    return dip?.id;
  }

  private async offset(
    tx: ReadCommittedTransaction,
    tank: Tank,
    relatesToId: number,
    countedByDipId: string,
    litres: number,
    actorId: string,
  ): Promise<number> {
    const reason = 'Already measured by a dip';
    const row = { type: 'OFFSET' as const, litres, relatesToId, countedByDipId, reason };
    return (await this.stock.post(tx, tank, row, actorId)).id;
  }

  private async write(
    tankId: string,
    work: (tx: ReadCommittedTransaction, tank: Tank) => Promise<number[]>,
  ): Promise<MovementResponse[]> {
    const ids = await readCommitted(this.db, async (tx) =>
      work(tx, await this.stock.lockTank(tx, tankId)),
    );
    return this.select(inArray(stockMovements.id, ids), asc(stockMovements.id));
  }
}
