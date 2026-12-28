import { eq, sql } from 'drizzle-orm';
import type { DemoResponse } from '../src/demo/demo.controller';
import * as s from '../src/db/schema';
import { resetDemoData } from '../src/db/seed/seed';
import { cookieOf, DEMO_PASSWORD } from './api-harness';
import { type Depot, startDepot } from './depot';

describe('resetting the demo data while it is in use', () => {
  let depot: Depot;
  const reset = () => resetDemoData(depot.db, DEMO_PASSWORD);
  const place = () =>
    depot.post('CUSTOMER', '/orders', { productId: depot.productId, volumeLitres: 20_000 });

  beforeAll(async () => {
    depot = await startDepot({ env: { RESET_EVERY_HOURS: 6 } });
  });
  afterAll(() => depot.stop());

  it('keeps demo visitors signed in, and removes what they did', async () => {
    const { body } = (await place().expect(201)) as { body: { id: string } };
    await reset();

    for (const role of ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] as const) {
      const me = (await depot.get(role, '/auth/me').expect(200)) as { body: object };
      expect(me.body).toMatchObject({ id: depot.ids[role], role });
    }
    await depot.get('CUSTOMER', `/orders/${body.id}`).expect(404);
    await place().expect(201);
  });

  it('signs out an account that a visitor created, because it no longer exists', async () => {
    const account = { email: 'visitor@demo.example', password: 'a-long-password' };
    await depot
      .post('ADMIN', '/users', { ...account, name: 'Visitor', role: 'FINANCE' })
      .expect(201);
    const cookie = cookieOf(await depot.api.http().post('/auth/login').send(account).expect(204));
    await depot.api.http().get('/auth/me').set('Cookie', cookie).expect(200);

    await reset();
    await depot.api.http().get('/auth/me').set('Cookie', cookie).expect(401);
  });

  it('does not bring back a session that has expired', async () => {
    const userId = depot.ids.FINANCE;
    const expired = { tokenHash: 'expired', userId, expiresAt: new Date(Date.now() - 1_000) };
    await depot.db.insert(s.sessions).values(expired);
    await reset();
    expect(await depot.db.$count(s.sessions, eq(s.sessions.tokenHash, 'expired'))).toBe(0);
    expect(await depot.db.$count(s.sessions)).toBeGreaterThan(0);
  });

  it('waits for a request that is halfway, without blocking others for long', async () => {
    const [tank] = await depot.db.select().from(s.tanks).limit(1);
    let resetting: Promise<void> | undefined;
    await depot.db.transaction(async (tx) => {
      await tx.select().from(s.tanks).where(eq(s.tanks.id, tank!.id)).for('update');
      resetting = reset();
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      // The reset has taken this table by now, and must hand it back first.
      await tx.execute(sql`lock table ${s.auditLog} in row exclusive mode`);
    });
    await resetting;
    await depot.get('ADMIN', '/tanks').expect(200);
  });

  it('never causes a server error or a sign-out for people working through it', async () => {
    const [tank] = await depot.db.select().from(s.tanks).where(eq(s.tanks.code, 'TK-01'));
    let done = false;
    const seen = new Map<number, number>();
    const visitor = async (request: () => PromiseLike<{ status: number }>) => {
      while (!done) {
        const { status } = await request();
        seen.set(status, (seen.get(status) ?? 0) + 1);
      }
    };
    const receipt = () =>
      depot.post('OPERATIONS', '/stock/receipts', {
        tankId: tank!.id,
        litres: 1,
        reference: 'GRN-RESET',
        occurredAt: new Date().toISOString(),
      });
    const working = [
      visitor(place),
      visitor(receipt),
      visitor(() => depot.get('ADMIN', '/audit-log')),
      visitor(() => depot.get('FINANCE', '/reconciliations')),
    ];
    try {
      for (let i = 0; i < 8; i++) await reset();
    } finally {
      done = true;
      await Promise.all(working);
    }
    expect(seen.get(200)).toBeGreaterThan(0);
    expect(seen.get(201)).toBeGreaterThan(0);
    // 404 is true for an order that a reset removed between being saved and being read back.
    const unexpected = [...seen.keys()].filter((status) => ![200, 201, 404].includes(status));
    expect(unexpected).toEqual([]);
  }, 30_000);

  it('tells anyone when the next reset is', async () => {
    const { body } = (await depot.api.http().get('/demo').expect(200)) as { body: DemoResponse };
    const wait = new Date(body.nextResetAt!).getTime() - Date.now();
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(6 * 3_600_000);
  });
});
