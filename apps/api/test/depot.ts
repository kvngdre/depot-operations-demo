import { and, asc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type request from 'supertest';
import type { Role } from '../src/auth/access.decorators';
import { createDatabase } from '../src/db/client';
import * as s from '../src/db/schema';
import type { TankResponse } from '../src/catalogue/catalogue.dto';
import type { OrderDetail } from '../src/orders/orders.dto';
import type { ReconciliationDetail } from '../src/reconciliation/reconciliation.dto';
import type { VisitResponse } from '../src/visits/visits.dto';
import { type Api, resetTestData, startApi } from './api-harness';
import { TEST_OWNER_URL } from './database-urls';

const HOUR = 3_600_000;
export const TRUCK_LITRES = 50_000;

/**
 * A running API with a user signed in for each role, and shortcuts for reaching any point in the
 * workflow through real requests. Tests make their own bays, tanks and trucks, so they do not
 * depend on the demo data or on each other.
 */
export async function startDepot(options?: Parameters<typeof startApi>[0]) {
  await resetTestData();
  const api: Api = await startApi(options);
  const { db, pool } = createDatabase(TEST_OWNER_URL);
  const cookies = {} as Record<Role, string>;
  const ids = {} as Record<Role, string>;
  for (const role of ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] as const) {
    cookies[role] = await api.signIn(role);
    const me = await api.http().get('/auth/me').set('Cookie', cookies[role]).expect(200);
    ids[role] = (me.body as { id: string }).id;
  }
  const [product] = await db.select().from(s.products).where(eq(s.products.code, 'AGO'));
  const productId = product!.id;
  let slot = 0;

  const get = (role: Role, path: string) => api.http().get(path).set('Cookie', cookies[role]);
  const post = (role: Role, path: string, body: object = {}) =>
    api.http().post(path).set('Cookie', cookies[role]).send(body);
  const patch = (role: Role, path: string, body: object) =>
    api.http().patch(path).set('Cookie', cookies[role]).send(body);
  const tag = () => randomUUID().slice(0, 12).toUpperCase();

  const depot = {
    api,
    db,
    cookies,
    ids,
    productId,
    get,
    post,
    patch,
    stop: async () => {
      await api.stop();
      await pool.end();
    },

    bay: async () => (await db.insert(s.bays).values({ code: tag() }).returning())[0]!,
    truck: async (capacityLitres = TRUCK_LITRES) =>
      (
        await db
          .insert(s.trucks)
          .values({ registration: tag(), haulier: 'Test', capacityLitres })
          .returning()
      )[0]!,
    tank: async (litres: number) => {
      const [tank] = await db
        .insert(s.tanks)
        .values({ code: tag(), productId, capacityLitres: 1_000_000, toleranceLitres: 100 })
        .returning();
      await db.insert(s.stockMovements).values({
        tankId: tank!.id,
        type: 'OPENING',
        litres,
        recordedBy: ids.ADMIN,
        occurredAt: new Date(Date.now() - 24 * HOUR),
      });
      return tank!;
    },
    /** Changes stock behind the API's back, without any of its checks. */
    adjust: (tankId: string, litres: number) =>
      db.insert(s.stockMovements).values({
        tankId,
        type: 'ADJUSTMENT',
        litres,
        reason: 'Test',
        recordedBy: ids.ADMIN,
      }),
    receipt: (tankId: string, litres: number, occurredAt = new Date()) =>
      post('OPERATIONS', '/stock/receipts', {
        tankId,
        litres,
        reference: 'GRN-1',
        occurredAt: occurredAt.toISOString(),
      }),
    correctReceipt: (id: number, litres: number) =>
      post('ADMIN', `/stock/receipts/${id}/correct`, { litres, reason: 'Misread note' }),
    adjustment: (tankId: string, litres: number, occurredAt = new Date()) =>
      post('ADMIN', '/stock/adjustments', {
        tankId,
        litres,
        reason: 'Spill at bay 2',
        occurredAt: occurredAt.toISOString(),
      }),
    dip: (tankId: string, measuredLitres: number) =>
      post('OPERATIONS', '/reconciliations', { tankId, measuredLitres }),
    dipped: async (tankId: string, measuredLitres: number) =>
      (await depot.dip(tankId, measuredLitres).expect(201)).body as ReconciliationDetail,
    close: (id: string, reason = 'Meter under-read') =>
      post('ADMIN', `/reconciliations/${id}/close`, { reason }),
    replaceDip: (id: string, measuredLitres: number) =>
      post('OPERATIONS', `/reconciliations/${id}/replace`, { measuredLitres, reason: 'Misread' }),
    period: async (id: string) =>
      (await get('FINANCE', `/reconciliations/${id}`).expect(200)).body as ReconciliationDetail,
    tankFigures: async (tankId: string) => {
      const response = await get('FINANCE', '/tanks').expect(200);
      return (response.body as TankResponse[]).find((row) => row.id === tankId)!;
    },
    stock: async (tankId: string) => {
      const rows = await db
        .select()
        .from(s.stockMovements)
        .where(eq(s.stockMovements.tankId, tankId));
      return rows.reduce((total, row) => total + row.litres, 0);
    },
    loadings: (tankId: string) =>
      db
        .select()
        .from(s.stockMovements)
        .where(and(eq(s.stockMovements.tankId, tankId), eq(s.stockMovements.type, 'LOADING'))),
    visitRow: async (id: string) =>
      (await db.select().from(s.truckVisits).where(eq(s.truckVisits.id, id)))[0]!,
    orderRow: async (id: string) =>
      (await db.select().from(s.orders).where(eq(s.orders.id, id)))[0]!,
    audit: (entityId: string) =>
      db
        .select()
        .from(s.auditLog)
        .where(eq(s.auditLog.entityId, entityId))
        .orderBy(asc(s.auditLog.id)),

    placed: async (volumeLitres = 40_000) =>
      (await post('CUSTOMER', '/orders', { productId, volumeLitres }).expect(201))
        .body as OrderDetail,
    paid: async (volumeLitres?: number) => {
      const order = await depot.placed(volumeLitres);
      return (await post('FINANCE', `/orders/${order.id}/confirm-payment`).expect(200))
        .body as OrderDetail;
    },
    approved: async (volumeLitres?: number) => {
      const order = await depot.paid(volumeLitres);
      return (await post('OPERATIONS', `/orders/${order.id}/approve`).expect(200))
        .body as OrderDetail;
    },
    /** A request body for a slot no other test uses. Pass only what the test cares about. */
    booking: async (overrides: Partial<Booking> = {}): Promise<Booking> => ({
      orderId: overrides.orderId ?? (await depot.approved()).id,
      truckId: overrides.truckId ?? (await depot.truck()).id,
      bayId: overrides.bayId ?? (await depot.bay()).id,
      tankId: overrides.tankId ?? (await depot.tank(500_000)).id,
      slotStart: overrides.slotStart ?? new Date(Date.now() + ++slot * 2 * HOUR).toISOString(),
    }),
    scheduled: async (overrides?: Partial<Booking>) =>
      (await post('OPERATIONS', '/visits', await depot.booking(overrides)).expect(201))
        .body as VisitResponse,
    arrived: async (overrides?: Partial<Booking>) => {
      const visit = await depot.scheduled(overrides);
      return depot.act(visit.id, 'arrive');
    },
    loading: async (overrides?: Partial<Booking>) => {
      const visit = await depot.arrived(overrides);
      return depot.act(visit.id, 'start-loading');
    },
    loaded: async (overrides?: Partial<Booking>) => {
      const visit = await depot.loading(overrides);
      return depot.act(visit.id, 'record-loading', { loadedLitres: visit.volumeLitres });
    },
    /** Performs a visit action that must succeed. */
    act: async (id: string, action: string, body?: object) =>
      (await post('OPERATIONS', `/visits/${id}/${action}`, body).expect(200)).body as VisitResponse,
    /** Performs a visit action that may fail. */
    tryAct: (id: string, action: string, body?: object) =>
      post('OPERATIONS', `/visits/${id}/${action}`, body),

    /**
     * Holds a tank's lock, waits until another connection is truly blocked by it, runs `change`
     * inside the lock's transaction, and only then lets go.
     */
    whileTankLocked: async (
      tankId: string,
      blocked: () => Promise<request.Response>,
      change: (movement: (litres: number) => Promise<unknown>) => Promise<unknown>,
    ): Promise<request.Response> => {
      let response!: Promise<request.Response>;
      await db.transaction(async (tx) => {
        await tx.select().from(s.tanks).where(eq(s.tanks.id, tankId)).for('update');
        response = blocked();
        let waiting = false;
        for (let i = 0; i < 100 && !waiting; i++) {
          await new Promise((resolve) => setTimeout(resolve, 20));
          const { rows } = await tx.execute(sql`
            select 1 from pg_stat_activity
            where usename = 'depot_app' and pg_backend_pid() = any(pg_blocking_pids(pid))`);
          waiting = rows.length > 0;
        }
        if (!waiting) throw new Error('The request did not wait for the tank lock');
        await change((litres) =>
          tx.insert(s.stockMovements).values({
            tankId,
            type: 'ADJUSTMENT',
            litres,
            reason: 'Test',
            recordedBy: ids.ADMIN,
          }),
        );
      });
      return response;
    },
  };
  return depot;
}

export interface Booking {
  orderId: string;
  truckId: string;
  bayId: string;
  tankId: string;
  slotStart: string;
}
export type Depot = Awaited<ReturnType<typeof startDepot>>;

export const codeOf = (response: request.Response) => (response.body as { code?: string }).code;

/** Checks that exactly one of two rival requests won, and returns the loser's error code. */
export function onlyOneWon(responses: request.Response[]): string | undefined {
  expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  return codeOf(responses.find((response) => response.status === 409)!);
}
