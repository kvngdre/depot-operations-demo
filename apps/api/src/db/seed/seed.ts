import { hash } from '@node-rs/argon2';
import { sql } from 'drizzle-orm';
import type { Database } from '../client';
import * as s from '../schema';
import { buildDemoData } from './demo-data';

/** Clears every table and loads fresh demo data. If anything fails, the old data stays. */
export async function resetDemoData(db: Database, password: string, now = new Date()) {
  const data = buildDemoData(now, await hash(password));

  await db.transaction(async (tx) => {
    // TRUNCATE is reserved for the owner role. It is the only way history is ever removed.
    await tx.execute(sql`
      truncate ${s.auditLog}, ${s.stockMovements}, ${s.reconciliations}, ${s.orderEvents},
        ${s.truckVisits}, ${s.orders}, ${s.sessions}, ${s.users}, ${s.customers}, ${s.trucks},
        ${s.bays}, ${s.tanks}, ${s.products}
      restart identity`);

    await tx.insert(s.products).values(data.products);
    await tx.insert(s.tanks).values(data.tanks);
    await tx.insert(s.bays).values(data.bays);
    await tx.insert(s.trucks).values(data.trucks);
    await tx.insert(s.customers).values(data.customers);
    await tx.insert(s.users).values(data.users);
    await tx.insert(s.orders).values(data.orders);
    await tx.insert(s.truckVisits).values(data.visits);
    await tx.insert(s.orderEvents).values(data.orderEvents);
    await tx.insert(s.reconciliations).values(data.reconciliations);
    await tx.insert(s.stockMovements).values(data.movements);
    await tx.insert(s.auditLog).values(data.auditLog);
  });
}

/** True once any user exists, so an ordinary restart never wipes work in progress. */
export async function hasData(db: Database): Promise<boolean> {
  return (await db.$count(s.users)) > 0;
}
