import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { AuditService } from '../audit/audit.service';
import { RuleViolation } from '../common/api-error';
import { litres } from '../common/litres';
import type { Database } from '../db/client';
import { DB } from '../db/database.module';
import { type ReadCommittedTransaction, readCommitted } from '../db/read-committed';
import { reconciliations, stockMovements, tanks, users } from '../db/schema';
import { MovementsService } from '../stock/movements.service';
import { available, type Dip, StockService, type Tank } from '../stock/stock.service';
import type {
  ReconciliationDetail,
  ReconciliationPage,
  ReconciliationsQuery,
  ReplaceDipRequest,
  RunningVariance,
  RecordDipRequest,
} from './reconciliation.dto';

export const RUNNING_PERIODS = 10;

const dipper = alias(users, 'dipper');
const closer = alias(users, 'closer');
const replacement = alias(reconciliations, 'replacement');

/**
 * Compares what the ledger expects with what a dip measured. A period runs from one dip to the
 * next, and its figures are fixed the moment the dip is recorded. See docs/adr/0007.
 */
@Injectable()
export class ReconciliationService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly stock: StockService,
    private readonly movements: MovementsService,
  ) {}

  async dip(actorId: string, request: RecordDipRequest): Promise<ReconciliationDetail> {
    const { tankId, measuredLitres } = request;
    const id = await readCommitted(this.db, async (tx) => {
      const tank = await this.stock.lockTank(tx, tankId);
      await this.stock.requireNothingLoading(tx, tank);
      requireFits(tank, measuredLitres);

      const now = await this.stock.clock(tx);
      const period = await this.currentPeriod(tx, tank);
      const { openingLitres, receiptsLitres, loadingsLitres, adjustmentsLitres } = period;
      const expectedLitres = openingLitres + receiptsLitres - loadingsLitres + adjustmentsLitres;
      const varianceLitres = measuredLitres - expectedLitres;
      const withinTolerance = Math.abs(varianceLitres) <= tank.toleranceLitres;

      const [row] = await tx
        .insert(reconciliations)
        .values({
          ...period,
          tankId,
          dippedAt: now,
          recordedAt: now,
          dippedBy: actorId,
          expectedLitres,
          measuredLitres,
          varianceLitres,
          toleranceLitres: tank.toleranceLitres,
          status: withinTolerance ? 'CLOSED' : 'OPEN',
          closedAt: withinTolerance ? now : null,
        })
        .returning();
      await this.auditDip(tx, tank, row!, actorId);
      if (withinTolerance) await this.postCorrection(tx, tank, row!, actorId, null);
      return row!.id;
    });
    return this.get(id);
  }

  /** Approves a variance, and brings the ledger into line with the dip. */
  async close(actorId: string, id: string, reason: string): Promise<ReconciliationDetail> {
    await this.change(id, async (tx, tank, row) => {
      if (row.status !== 'OPEN') {
        throw new RuleViolation('NOT_OPEN', 'This variance has already been dealt with.');
      }
      const readings = await this.readings(tx, row);
      if (readings.some((reading) => reading.dippedBy === actorId)) {
        throw new RuleViolation(
          'OWN_DIP',
          'You recorded this dip, so someone else must approve its variance.',
        );
      }
      await tx
        .update(reconciliations)
        .set({
          status: 'CLOSED',
          reason,
          closedBy: actorId,
          closedAt: await this.stock.clock(tx),
        })
        .where(eq(reconciliations.id, id));
      await this.audit.record(tx, {
        actorId,
        action: 'reconciliation.closed',
        entityType: 'reconciliation',
        entityId: id,
        before: { status: 'OPEN' },
        after: { status: 'CLOSED', tank: tank.code, varianceLitres: row.varianceLitres, reason },
      });
      await this.postCorrection(tx, tank, row, actorId, reason);
    });
    return this.get(id);
  }

  /**
   * Replaces a wrong reading with the right one for the same moment, so the period's movements stay
   * the same. The new reading always waits for Admin, even within tolerance. Otherwise a shortage
   * could be hidden by "correcting" the dip that found it.
   */
  async replace(
    actorId: string,
    id: string,
    { measuredLitres, reason }: ReplaceDipRequest,
  ): Promise<ReconciliationDetail> {
    const newId = await this.change(id, async (tx, tank, row) => {
      const latest = await this.stock.latestDip(tx, tank.id);
      if (latest?.id !== id) {
        throw new RuleViolation(
          'NOT_LATEST_DIP',
          row.status === 'REPLACED'
            ? 'This reading has already been replaced.'
            : `${tank.code} has been dipped again since. The later dip shows the opposite variance, so explain both when they are closed.`,
        );
      }
      if (measuredLitres === row.measuredLitres) {
        throw new RuleViolation('NO_CHANGE', 'The dip already has this reading.');
      }
      await this.stock.requireNothingLoading(tx, tank);
      requireFits(tank, measuredLitres);

      await tx
        .update(reconciliations)
        .set({ status: 'REPLACED' })
        .where(eq(reconciliations.id, id));
      const [posted] = await tx
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.reconciliationId, id));
      if (posted) {
        const reversal = {
          type: 'REVERSAL' as const,
          litres: -posted.litres,
          relatesToId: posted.id,
          reason,
        };
        await this.stock.post(tx, tank, reversal, actorId);
      }

      // Everything the period counted is copied. Only the reading and the variance differ.
      const { afterMovementId, throughMovementId, dippedAt, toleranceLitres } = row;
      const { openingLitres, receiptsLitres, loadingsLitres, adjustmentsLitres } = row;
      const [created] = await tx
        .insert(reconciliations)
        .values({
          tankId: tank.id,
          afterMovementId,
          throughMovementId,
          dippedAt,
          recordedAt: await this.stock.clock(tx),
          dippedBy: actorId,
          openingLitres,
          receiptsLitres,
          loadingsLitres,
          adjustmentsLitres,
          expectedLitres: row.expectedLitres,
          measuredLitres,
          varianceLitres: measuredLitres - row.expectedLitres,
          toleranceLitres,
          status: 'OPEN',
          replacesId: id,
          replacementReason: reason,
        })
        .returning();
      const balance = await this.stock.balance(tx, tank.id);
      if (available(balance) < 0) {
        throw new RuleViolation(
          'READING_TOO_LOW',
          'More than this has left the tank since the dip. Check the reading, or dip the tank again.',
        );
      }
      this.stock.requireRoom(tank, balance, 0);
      await this.audit.record(tx, {
        actorId,
        action: 'tank.dip_replaced',
        entityType: 'reconciliation',
        entityId: id,
        before: { status: row.status, measuredLitres: row.measuredLitres },
        after: { status: 'REPLACED', tank: tank.code, measuredLitres, reason },
      });
      await this.auditDip(tx, tank, created!, actorId);
      return created!.id;
    });
    return this.get(newId);
  }

  async list(query: ReconciliationsQuery): Promise<ReconciliationPage> {
    const { tankId, status, cursor, limit } = query;
    const rows = await this.select()
      .where(
        and(
          tankId ? eq(reconciliations.tankId, tankId) : undefined,
          status && eq(reconciliations.status, status),
          cursor
            ? sql`(${reconciliations.dippedAt}, ${reconciliations.id}) < (select c.dipped_at, c.id from reconciliations c where c.id = ${cursor})`
            : undefined,
        ),
      )
      .orderBy(desc(reconciliations.dippedAt), desc(reconciliations.id))
      .limit(limit + 1);
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }

  async get(id: string): Promise<ReconciliationDetail> {
    const [row] = await this.select().where(eq(reconciliations.id, id));
    const [period] = await this.db.select().from(reconciliations).where(eq(reconciliations.id, id));
    if (!row || !period) throw new NotFoundException('Reconciliation not found');

    const oldestFirst = asc(stockMovements.id);
    // A late entry may point to a reading that was replaced afterwards.
    const readingIds = (await this.readings(this.db, period)).map((reading) => reading.id);
    const posted = this.db
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(eq(stockMovements.reconciliationId, id));
    const [movements, lateEntries, corrections] = await Promise.all([
      this.movements.select(countedBetween(period), oldestFirst),
      this.movements.select(inArray(stockMovements.countedByDipId, readingIds), oldestFirst),
      this.movements.select(
        or(
          eq(stockMovements.reconciliationId, id),
          and(eq(stockMovements.type, 'REVERSAL'), inArray(stockMovements.relatesToId, posted)),
        ),
        oldestFirst,
      ),
    ]);
    return { ...row, movements, lateEntries, corrections };
  }

  /** Small shortages that each pass the tolerance can still add up. This only shows them. */
  async runningVariance(): Promise<RunningVariance[]> {
    const { rows } = await this.db.execute<RunningVariance & Record<string, unknown>>(sql`
      select t.id as "tankId", t.code as "tank",
        count(r.id)::int as "periods",
        (count(r.id) filter (where r.variance_litres < 0))::int as "shortPeriods",
        coalesce(sum(r.variance_litres), 0)::int as "totalLitres"
      from tanks t
      left join lateral (
        select id, variance_litres from reconciliations
        where tank_id = t.id and status <> 'REPLACED'
        order by dipped_at desc limit ${RUNNING_PERIODS}
      ) r on true
      group by t.id, t.code
      order by t.code`);
    return rows;
  }

  /** What has been recorded since the last dip. The tank must be locked. */
  private async currentPeriod(tx: ReadCommittedTransaction, tank: Tank) {
    const previous = await this.stock.latestDip(tx, tank.id);
    const [opening] = await tx
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.tankId, tank.id), eq(stockMovements.type, 'OPENING')));
    const afterMovementId = previous?.throughMovementId ?? opening?.id ?? 0;

    const [last] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(eq(stockMovements.tankId, tank.id))
      .orderBy(desc(stockMovements.id))
      .limit(1);
    const throughMovementId = Math.max(last?.id ?? 0, afterMovementId);
    const total = (types: string) =>
      sql<number>`coalesce(sum(${stockMovements.litres}) filter (where ${stockMovements.type}::text = any(string_to_array(${types}, ','))), 0)::int`;
    const [totals] = await tx
      .select({
        // A receipt reversed in the same period cancels out here.
        receipts: total('RECEIPT,REVERSAL'),
        loadings: total('LOADING'),
        adjustments: total('ADJUSTMENT'),
      })
      .from(stockMovements)
      .where(countedBetween({ tankId: tank.id, afterMovementId, throughMovementId }));
    return {
      afterMovementId,
      throughMovementId,
      openingLitres: previous?.measuredLitres ?? opening?.litres ?? 0,
      receiptsLitres: totals!.receipts,
      loadingsLitres: totals!.loadings === 0 ? 0 : -totals!.loadings,
      adjustmentsLitres: totals!.adjustments,
    };
  }

  private async postCorrection(
    tx: ReadCommittedTransaction,
    tank: Tank,
    { id, varianceLitres }: Dip,
    actorId: string,
    reason: string | null,
  ): Promise<void> {
    if (varianceLitres === 0) return;
    const row = { type: 'RECONCILIATION' as const, litres: varianceLitres, reconciliationId: id };
    await this.stock.post(tx, tank, { ...row, reason }, actorId);
  }

  /** This reading and every earlier one it stands in for. */
  private async readings(
    db: Pick<Database, 'select'>,
    row: Pick<Dip, 'id' | 'dippedBy' | 'replacesId'>,
  ) {
    const found = [row];
    while (found.at(-1)!.replacesId) {
      const [earlier] = await db
        .select()
        .from(reconciliations)
        .where(eq(reconciliations.id, found.at(-1)!.replacesId!));
      found.push(earlier!);
    }
    return found;
  }

  private async auditDip(tx: ReadCommittedTransaction, tank: Tank, row: Dip, actorId: string) {
    const { measuredLitres, expectedLitres, varianceLitres, status, dippedAt } = row;
    await this.audit.record(tx, {
      actorId,
      action: 'tank.dipped',
      entityType: 'reconciliation',
      entityId: row.id,
      after: {
        tank: tank.code,
        dippedAt: dippedAt.toISOString(),
        measuredLitres,
        expectedLitres,
        varianceLitres,
        status,
      },
    });
  }

  private change<T>(
    id: string,
    work: (tx: ReadCommittedTransaction, tank: Tank, row: Dip) => Promise<T>,
  ): Promise<T> {
    return readCommitted(this.db, async (tx) => {
      const find = () => tx.select().from(reconciliations).where(eq(reconciliations.id, id));
      // Read once to learn which tank to lock, then again to see it as it is after the wait.
      const [found] = await find();
      if (!found) throw new NotFoundException('Reconciliation not found');
      const tank = await this.stock.lockTank(tx, found.tankId);
      const [row] = await find();
      return work(tx, tank, row!);
    });
  }

  private select() {
    return this.db
      .select({
        id: reconciliations.id,
        tankId: tanks.id,
        tank: tanks.code,
        status: reconciliations.status,
        dippedAt: reconciliations.dippedAt,
        recordedAt: reconciliations.recordedAt,
        dippedBy: dipper.name,
        openingLitres: reconciliations.openingLitres,
        receiptsLitres: reconciliations.receiptsLitres,
        loadingsLitres: reconciliations.loadingsLitres,
        adjustmentsLitres: reconciliations.adjustmentsLitres,
        expectedLitres: reconciliations.expectedLitres,
        measuredLitres: reconciliations.measuredLitres,
        varianceLitres: reconciliations.varianceLitres,
        toleranceLitres: reconciliations.toleranceLitres,
        flagged: sql<boolean>`${reconciliations.flagged}`,
        reason: reconciliations.reason,
        closedAt: reconciliations.closedAt,
        closedBy: closer.name,
        replacesId: reconciliations.replacesId,
        replacementReason: reconciliations.replacementReason,
        replacedById: replacement.id,
      })
      .from(reconciliations)
      .innerJoin(tanks, eq(tanks.id, reconciliations.tankId))
      .innerJoin(dipper, eq(dipper.id, reconciliations.dippedBy))
      .leftJoin(closer, eq(closer.id, reconciliations.closedBy))
      .leftJoin(replacement, eq(replacement.replacesId, reconciliations.id));
  }
}

/**
 * The movements a period counts. Late entries are left out because an earlier dip counted them, and
 * corrections because the period already opened at the measured volume.
 */
function countedBetween(period: {
  tankId: string;
  afterMovementId: number;
  throughMovementId: number;
}) {
  return and(
    eq(stockMovements.tankId, period.tankId),
    gt(stockMovements.id, period.afterMovementId),
    lte(stockMovements.id, period.throughMovementId),
    isNull(stockMovements.countedByDipId),
    sql`${stockMovements.type} <> 'RECONCILIATION'`,
    // The reversal of a correction belongs with the correction.
    sql`not exists (
      select 1 from stock_movements original
      where original.id = ${stockMovements.relatesToId} and original.type = 'RECONCILIATION'
    )`,
  );
}

function requireFits(tank: Tank, measuredLitres: number): void {
  if (measuredLitres > tank.capacityLitres) {
    throw new RuleViolation(
      'ABOVE_CAPACITY',
      `${tank.code} holds at most ${litres(tank.capacityLitres)}. Check the reading.`,
    );
  }
}
