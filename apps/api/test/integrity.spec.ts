import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createDatabase, type Database } from '../src/db/client';
import { findDatabaseError } from '../src/db/errors';
import * as s from '../src/db/schema';
import { TEST_APP_URL, TEST_OWNER_URL } from './database-urls';

/** Runs a statement that must fail, and returns the constraint or error code that stopped it. */
async function rejection(statement: PromiseLike<unknown>): Promise<string> {
  try {
    await statement;
  } catch (error) {
    const cause = findDatabaseError(error);
    if (!cause) throw error;
    return cause.constraint ?? cause.code ?? 'unknown';
  }
  throw new Error('Expected the database to reject this statement');
}

const INSUFFICIENT_PRIVILEGE = '42501';
const RESTRICT_VIOLATION = '23001';
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 0, 5, hour, minute));

describe('rules enforced by the database', () => {
  let app: { db: Database; pool: Pool };
  let owner: { db: Database; pool: Pool };
  let userId: string;
  let customerId: string;
  let productId: string;
  let tankId: string;
  let bays: string[];
  let trucks: string[];

  beforeAll(() => {
    app = createDatabase(TEST_APP_URL);
    owner = createDatabase(TEST_OWNER_URL);
  });

  afterAll(async () => {
    await app.pool.end();
    await owner.pool.end();
  });

  // Every test gets its own records, so tests do not depend on each other or on running order.
  beforeEach(async () => {
    const tag = randomUUID();
    const only = <T>(rows: T[]): T => rows[0]!;
    const { db } = app;
    customerId = only(await db.insert(s.customers).values({ name: tag }).returning()).id;
    userId = only(
      await db
        .insert(s.users)
        .values({ email: `${tag}@test.example`, name: 'Test', passwordHash: '!', role: 'ADMIN' })
        .returning(),
    ).id;
    productId = only(
      await db.insert(s.products).values({ code: tag, name: 'Test' }).returning(),
    ).id;
    tankId = only(
      await db
        .insert(s.tanks)
        .values({ code: tag, productId, capacityLitres: 100_000, toleranceLitres: 100 })
        .returning(),
    ).id;
    bays = (
      await db
        .insert(s.bays)
        .values([{ code: `${tag}-1` }, { code: `${tag}-2` }])
        .returning()
    ).map((bay) => bay.id);
    trucks = (
      await db
        .insert(s.trucks)
        .values(
          [1, 2].map((n) => ({ registration: `${tag}-${n}`, haulier: 'T', capacityLitres: 1 })),
        )
        .returning()
    ).map((truck) => truck.id);
  });

  async function newOrder(): Promise<string> {
    const [order] = await app.db
      .insert(s.orders)
      .values({ customerId, productId, volumeLitres: 1_000, placedBy: userId })
      .returning();
    return order!.id;
  }

  async function book(visit: Partial<typeof s.truckVisits.$inferInsert> = {}) {
    const [row] = await app.db
      .insert(s.truckVisits)
      .values({
        orderId: visit.orderId ?? (await newOrder()),
        truckId: trucks[0]!,
        bayId: bays[0]!,
        tankId,
        slotStart: at(9),
        slotEnd: at(10),
        scheduledBy: userId,
        ...visit,
      })
      .returning();
    return row!;
  }

  describe('bookings', () => {
    it('rejects two trucks in one bay at overlapping times', async () => {
      await book();
      const clash = book({ truckId: trucks[1]!, slotStart: at(9, 30), slotEnd: at(10, 30) });
      expect(await rejection(clash)).toBe('truck_visits_bay_no_overlap');
    });

    it('lets only one of two simultaneous bookings take the bay', async () => {
      const orders = [await newOrder(), await newOrder()];
      const results = await Promise.allSettled(
        orders.map((orderId, i) => book({ orderId, truckId: trucks[i]! })),
      );
      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    });

    it('allows back-to-back slots, and reuse of a cancelled slot', async () => {
      const first = await book();
      await book({ truckId: trucks[1]!, slotStart: at(10), slotEnd: at(11) });
      await app.db
        .update(s.truckVisits)
        .set({ status: 'CANCELLED' })
        .where(eq(s.truckVisits.id, first.id));
      await expect(book()).resolves.toBeDefined();
    });

    it('rejects one truck in two bays at overlapping times', async () => {
      await book();
      expect(await rejection(book({ bayId: bays[1]! }))).toBe('truck_visits_truck_no_overlap');
    });

    it('rejects a second active visit for the same order', async () => {
      const { orderId } = await book();
      const second = book({ orderId, truckId: trucks[1]!, bayId: bays[1]! });
      expect(await rejection(second)).toBe('truck_visits_one_active_per_order');
    });

    it('rejects a second truck loading while a late one is still in the bay', async () => {
      await book({ status: 'LOADING' });
      const next = book({
        status: 'LOADING',
        truckId: trucks[1]!,
        slotStart: at(12),
        slotEnd: at(13),
      });
      expect(await rejection(next)).toBe('truck_visits_one_loading_per_bay');
    });
  });

  it.each(['PAID', 'APPROVED', 'SCHEDULED', 'FULFILLED'] as const)(
    'rejects an order marked %s with no payment recorded',
    async (status) => {
      const id = await newOrder();
      const update = app.db
        .update(s.orders)
        .set({ status, approvedAt: at(9), approvedBy: userId })
        .where(eq(s.orders.id, id));
      expect(await rejection(update)).toBe('orders_paid_before_progress');
    },
  );

  describe('stock movements', () => {
    const add = (movement: Partial<typeof s.stockMovements.$inferInsert>) =>
      app.db
        .insert(s.stockMovements)
        .values({ tankId, type: 'RECEIPT', litres: 1, recordedBy: userId, ...movement });

    it('rejects a movement with the wrong sign', async () => {
      const { id: visitId } = await book();
      expect(await rejection(add({ litres: -5 }))).toBe('stock_movements_sign');
      expect(await rejection(add({ type: 'LOADING', visitId, litres: 5 }))).toBe(
        'stock_movements_sign',
      );
    });

    it('rejects a loading without a visit, and a second loading for one visit', async () => {
      expect(await rejection(add({ type: 'LOADING', litres: -5 }))).toBe('stock_movements_source');
      const { id: visitId } = await book();
      await add({ type: 'LOADING', litres: -5, visitId });
      expect(await rejection(add({ type: 'LOADING', litres: -5, visitId }))).toBe(
        'stock_movements_one_loading_per_visit',
      );
    });

    it('rejects an adjustment without a reason', async () => {
      expect(await rejection(add({ type: 'ADJUSTMENT', litres: -5, reason: ' ' }))).toBe(
        'stock_movements_adjustment_reason',
      );
    });
  });

  describe('reconciliations', () => {
    const dip = (values: Partial<typeof s.reconciliations.$inferInsert> = {}) =>
      app.db
        .insert(s.reconciliations)
        .values({
          tankId,
          afterMovementId: 0,
          throughMovementId: 0,
          dippedBy: userId,
          openingLitres: 1_000,
          receiptsLitres: 500,
          loadingsLitres: 300,
          adjustmentsLitres: -100,
          expectedLitres: 1_100,
          measuredLitres: 900,
          varianceLitres: -200,
          toleranceLitres: 100,
          status: 'OPEN',
          ...values,
        })
        .returning();

    it('flags a variance beyond tolerance, but not one exactly at it', async () => {
      const [beyond] = await dip();
      const [atLimit] = await dip({ measuredLitres: 1_000, varianceLitres: -100 });
      expect([beyond!.flagged, atLimit!.flagged]).toEqual([true, false]);
    });

    it('rejects figures that do not match the formula', async () => {
      expect(await rejection(dip({ expectedLitres: 1_101, varianceLitres: -201 }))).toBe(
        'reconciliations_expected_formula',
      );
      expect(await rejection(dip({ varianceLitres: 0 }))).toBe('reconciliations_variance_formula');
    });

    it('closes a flagged variance only with a written reason', async () => {
      const [row] = await dip();
      const close = (reason: string | null) =>
        app.db
          .update(s.reconciliations)
          .set({ status: 'CLOSED', closedAt: at(12), closedBy: userId, reason })
          .where(eq(s.reconciliations.id, row!.id));
      expect(await rejection(close(null))).toBe('reconciliations_flagged_needs_reason');
      expect(await rejection(close('  '))).toBe('reconciliations_flagged_needs_reason');
      await expect(close('Meter under-read, recalibrated')).resolves.toBeDefined();
    });

    it('does not let the API role rewrite the measured figures', async () => {
      const update = app.db.update(s.reconciliations).set({ measuredLitres: 1 });
      expect(await rejection(update)).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });

  describe.each(['audit_log', 'stock_movements', 'order_events'])('%s is append-only', (name) => {
    const table = sql.identifier(name);

    it('denies the API role update, delete and truncate', async () => {
      for (const statement of [
        sql`update ${table} set occurred_at = now()`,
        sql`delete from ${table}`,
        sql`truncate ${table}`,
      ]) {
        expect(await rejection(app.db.execute(statement))).toBe(INSUFFICIENT_PRIVILEGE);
      }
    });

    it('stops even the owner updating or deleting', async () => {
      for (const statement of [
        sql`update ${table} set occurred_at = now()`,
        sql`delete from ${table}`,
      ]) {
        expect(await rejection(owner.db.execute(statement))).toBe(RESTRICT_VIOLATION);
      }
    });
  });
});
