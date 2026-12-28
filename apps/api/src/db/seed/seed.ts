import { hash } from '@node-rs/argon2';
import { and, eq, gt, sql } from 'drizzle-orm';
import { setTimeout as sleep } from 'node:timers/promises';
import { announceReset } from '../../live/announcements';
import type { Database } from '../client';
import * as s from '../schema';
import { buildDemoData } from './demo-data';

const ATTEMPTS = 20;

/** Clears every table and loads fresh demo data. If anything fails, the old data stays. */
export async function resetDemoData(db: Database, password: string, now = new Date()) {
  const data = buildDemoData(now, await hash(password));

  for (let attempt = 1; ; attempt++) {
    try {
      return await replaceData(db, data);
    } catch (error) {
      if (attempt === ATTEMPTS || !gaveWay(error)) throw error;
      await sleep(250);
    }
  }
}

async function replaceData(db: Database, data: ReturnType<typeof buildDemoData>): Promise<void> {
  await db.transaction(async (tx) => {
    // The reset needs every table at once, so it can meet a visitor's request halfway. It gives up
    // before PostgreSQL's own one-second deadlock check, which might cancel the visitor instead.
    await tx.execute(sql`set local lock_timeout = '500ms'`);

    // The demo accounts have the same ids after every reset, so whoever uses one stays signed in.
    await tx.execute(sql`lock table ${s.sessions} in access exclusive mode`);
    const { tokenHash, userId, expiresAt, createdAt } = s.sessions;
    const kept = await tx
      .select({ tokenHash, userId, expiresAt, createdAt })
      .from(s.sessions)
      .innerJoin(s.users, eq(s.users.id, userId))
      .where(and(eq(s.users.isDemo, true), gt(expiresAt, new Date())));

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
    if (kept.length > 0) await tx.insert(s.sessions).values(kept);
    await announceReset(tx);
  });
}

/** True if the reset stopped to let a request finish: a lock timeout or a deadlock. */
function gaveWay(error: unknown): boolean {
  const { code, cause } = error as { code?: string; cause?: unknown };
  if (code === '55P03' || code === '40P01') return true;
  return cause !== undefined && gaveWay(cause);
}

/** True once any user exists, so an ordinary restart never wipes work in progress. */
export async function hasData(db: Database): Promise<boolean> {
  return (await db.$count(s.users)) > 0;
}
