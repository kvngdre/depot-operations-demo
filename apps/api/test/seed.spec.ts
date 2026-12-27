import { asc, eq, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createDatabase, type Database } from '../src/db/client';
import * as s from '../src/db/schema';
import { hasData, resetDemoData } from '../src/db/seed/seed';
import { TEST_OWNER_URL } from './database-urls';

const NOW = new Date('2026-03-10T12:34:56Z');

describe('resetDemoData', () => {
  let db: Database;
  let pool: Pool;

  beforeAll(() => {
    ({ db, pool } = createDatabase(TEST_OWNER_URL));
  });
  afterAll(() => pool.end());

  const snapshot = async () => ({
    orders: await db.select().from(s.orders).orderBy(asc(s.orders.number)),
    visits: await db.select().from(s.truckVisits).orderBy(asc(s.truckVisits.id)),
    movements: await db.select().from(s.stockMovements).orderBy(asc(s.stockMovements.id)),
    reconciliations: await db.select().from(s.reconciliations).orderBy(asc(s.reconciliations.id)),
    audit: await db.select().from(s.auditLog).orderBy(asc(s.auditLog.id)),
  });

  it('satisfies every database rule and gives the same result when repeated', async () => {
    await resetDemoData(db, 'demo-password', NOW);
    const first = await snapshot();
    await db.insert(s.customers).values({ name: 'Added by a visitor' });
    await resetDemoData(db, 'demo-password', NOW);

    expect(await snapshot()).toEqual(first);
    expect(await db.$count(s.customers)).toBe(4);
    expect(await hasData(db)).toBe(true);
    expect(first.orders[0]!.reference).toBe('ORD-10001');
  });

  it('gives each reconciliation the ledger rows its figures came from', async () => {
    const mismatches = await db.execute(sql`
      select r.id from reconciliations r
      join stock_movements m on m.tank_id = r.tank_id
        and m.id > r.after_movement_id and m.id <= r.through_movement_id
        and m.type <> 'RECONCILIATION'
      group by r.id
      having sum(m.litres) <> r.expected_litres - r.opening_litres`);
    expect(mismatches.rows).toEqual([]);
  });

  it('leaves book stock differing from the last dip only where a variance is open', async () => {
    const open = await db
      .select()
      .from(s.reconciliations)
      .where(eq(s.reconciliations.status, 'OPEN'));
    expect(open).toHaveLength(1);

    for (const tank of await db.select().from(s.tanks)) {
      const { rows } = await db.execute<{ book: number; dip: number }>(sql`
        select sum(m.litres)::int as book, last.measured_litres as dip
        from (select * from reconciliations where tank_id = ${tank.id}
              order by dipped_at desc limit 1) last
        join stock_movements m on m.tank_id = last.tank_id
          and (m.id <= last.through_movement_id or m.reconciliation_id = last.id)
        group by last.measured_litres`);
      const variance = open[0]!.tankId === tank.id ? open[0]!.varianceLitres : 0;
      expect(rows[0]!.dip - rows[0]!.book).toBe(variance);
    }
  });
});
