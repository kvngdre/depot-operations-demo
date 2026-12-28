import { eq, ne, sql } from 'drizzle-orm';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { SessionsService } from '../src/auth/sessions.service';
import { createDatabase, type Transaction } from '../src/db/client';
import * as s from '../src/db/schema';
import { resetDemoData } from '../src/db/seed/seed';
import { announce } from '../src/live/announcements';
import { LiveService, MAX_PER_SESSION, SIGNED_OUT } from '../src/live/live.service';
import { cookieOf, DEMO_PASSWORD } from './api-harness';
import { TEST_APP_URL } from './database-urls';
import { type Depot, startDepot } from './depot';

const ORIGIN = 'http://localhost:3000';
/** Long enough for a message that should not come. One that should arrives in a few milliseconds. */
const QUIET_MS = 300;

describe('live updates', () => {
  let depot: Depot;
  let address: string;
  const opened: WebSocket[] = [];

  const isListening = async () => {
    const { rows } = await depot.db.execute(
      sql`select pid from pg_stat_activity where query = 'listen changes' and state = 'idle'`,
    );
    return rows.length > 0;
  };
  const until = async (condition: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 100; i++) {
      if (await condition()) return;
      await sleep(50);
    }
    throw new Error('It did not happen within 5 seconds');
  };

  /** Resolves to the open connection, or to the status it was refused with. */
  const attempt = (headers: Record<string, string>, path = '/live') =>
    new Promise<WebSocket | number>((resolve, reject) => {
      const socket = new WebSocket(`${address}${path}`, { headers });
      socket.on('open', () => resolve(socket));
      socket.on('unexpected-response', (_request, response) => {
        response.resume();
        resolve(response.statusCode!);
      });
      socket.on('error', reject);
      opened.push(socket);
    });
  const open = async (cookie: string) => {
    const socket = await attempt({ cookie, origin: ORIGIN });
    if (typeof socket === 'number') throw new Error(`Refused with ${socket}`);
    const heard: string[] = [];
    socket.on('message', (data: Buffer) => heard.push(data.toString()));
    return { socket, heard };
  };
  const closeCode = (socket: WebSocket) =>
    new Promise<number>((resolve) => socket.once('close', resolve));

  beforeAll(async () => {
    depot = await startDepot({ env: { WEB_ORIGIN: ORIGIN } });
    await depot.api.app.listen(0);
    const { port } = depot.api.app.getHttpServer().address() as AddressInfo;
    address = `ws://127.0.0.1:${port}`;
    await until(isListening);
  });
  afterEach(() => opened.splice(0).forEach((socket) => socket.terminate()));
  afterAll(() => depot.stop());

  describe('who hears what', () => {
    const ORDERS = '{"changed":"orders"}';
    const STOCK = '{"changed":"stock"}';

    it('tells staff and the customer about an order, without saying which one', async () => {
      const customer = await open(depot.cookies.CUSTOMER);
      const finance = await open(depot.cookies.FINANCE);
      const order = await depot.placed();
      await until(() => customer.heard.length > 0 && finance.heard.length > 0);
      expect(customer.heard).toEqual([ORDERS]);
      expect(finance.heard).toEqual([ORDERS]);

      await depot.post('FINANCE', `/orders/${order.id}/confirm-payment`).expect(200);
      await until(() => customer.heard.length === 2);
    });

    it('never tells a customer about another company’s order', async () => {
      const [mine] = await depot.db
        .select()
        .from(s.users)
        .where(eq(s.users.id, depot.ids.CUSTOMER));
      const [other] = await depot.db
        .select()
        .from(s.customers)
        .where(ne(s.customers.id, mine!.customerId!));
      const account = { email: 'rival@demo.example', password: 'a-long-password' };
      await depot
        .post('ADMIN', '/users', {
          ...account,
          name: 'Rival',
          role: 'CUSTOMER',
          customerId: other!.id,
        })
        .expect(201);
      const rivalCookie = cookieOf(
        await depot.api.http().post('/auth/login').send(account).expect(204),
      );
      const customer = await open(depot.cookies.CUSTOMER);
      const rival = await open(rivalCookie);
      const operations = await open(depot.cookies.OPERATIONS);

      const visit = await depot.scheduled();
      await until(() => customer.heard.length > 0);
      await depot.act(visit.id, 'arrive');
      const before = operations.heard.length;
      await depot.api
        .http()
        .post('/orders')
        .set('Cookie', rivalCookie)
        .send({ productId: depot.productId, volumeLitres: 20_000 })
        .expect(201);
      await until(() => rival.heard.length > 0 && operations.heard.length > before);
      const heardByCustomer = customer.heard.length;
      await sleep(QUIET_MS);

      // The rival heard only its own order, and the customer heard nothing when that was placed.
      expect(rival.heard).toEqual([ORDERS]);
      expect(customer.heard).toHaveLength(heardByCustomer);
      expect(operations.heard.length).toBeGreaterThan(customer.heard.length);
    });

    it('tells a customer when their truck moves', async () => {
      const visit = await depot.scheduled();
      await sleep(QUIET_MS);
      const customer = await open(depot.cookies.CUSTOMER);
      await depot.act(visit.id, 'arrive');
      await until(() => customer.heard.length > 0);
      expect(customer.heard).toEqual([ORDERS]);
    });

    it('tells staff about stock, and customers nothing', async () => {
      const tank = await depot.tank(100_000);
      const customer = await open(depot.cookies.CUSTOMER);
      const finance = await open(depot.cookies.FINANCE);
      await depot.receipt(tank.id, 1_000).expect(201);
      await depot.dipped(tank.id, 90_000);
      await until(() => finance.heard.length >= 2);
      await sleep(QUIET_MS);
      expect(new Set(finance.heard)).toEqual(new Set([STOCK]));
      expect(customer.heard).toEqual([]);
    });

    it('announces nothing when a change is undone', async () => {
      const order = await depot.placed();
      await sleep(QUIET_MS);
      const finance = await open(depot.cookies.FINANCE);
      const { db, pool } = createDatabase(TEST_APP_URL);
      const change = async (tx: Transaction) => {
        await tx.execute(sql`update orders set volume_litres = 1000 where id = ${order.id}`);
        await announce(tx, 'order', order.id);
      };
      const undone = db.transaction(async (tx) => {
        await change(tx);
        throw new Error('Something failed later');
      });
      await expect(undone).rejects.toThrow('Something failed later');
      await sleep(QUIET_MS);
      expect(finance.heard).toEqual([]);

      // The same change is heard once it is really saved.
      await db.transaction(change);
      await pool.end();
      await until(() => finance.heard.length > 0);
    });

    it('tells everyone about a reset of the demo data', async () => {
      const customer = await open(depot.cookies.CUSTOMER);
      const admin = await open(depot.cookies.ADMIN);
      await resetDemoData(depot.db, DEMO_PASSWORD);
      await until(() => customer.heard.length > 0 && admin.heard.length > 0);
      expect(customer.heard).toEqual(['{"changed":"everything"}']);
    });
  });

  describe('who may connect', () => {
    it.each([
      ['without a session', { origin: ORIGIN }, 401],
      ['with a made-up session', { origin: ORIGIN, cookie: 'depot_session=guess' }, 401],
    ])('refuses a visitor %s', async (_name, headers, status) => {
      expect(await attempt(headers)).toBe(status);
    });

    it('refuses another site, even with a valid session', async () => {
      const cookie = depot.cookies.ADMIN;
      expect(await attempt({ cookie, origin: 'https://elsewhere.example' })).toBe(403);
      expect(await attempt({ cookie })).toBe(403);
    });

    it('refuses any other address', async () => {
      const headers = { cookie: depot.cookies.ADMIN, origin: ORIGIN };
      expect(await attempt(headers, '/orders')).toBe(404);
    });

    it('limits the connections of one session, and frees a place when one closes', async () => {
      const cookie = await depot.api.signIn('ADMIN');
      const all = [];
      for (let i = 0; i < MAX_PER_SESSION; i++) all.push(await open(cookie));
      expect(await attempt({ cookie, origin: ORIGIN })).toBe(429);
      await open(await depot.api.signIn('ADMIN'));

      const closed = closeCode(all[0]!.socket);
      all[0]!.socket.close();
      await closed;
      await open(cookie);
    });

    it('closes a connection that sends something', async () => {
      const { socket } = await open(depot.cookies.ADMIN);
      const code = closeCode(socket);
      socket.send('hello');
      expect(await code).toBe(1008);
    });
  });

  describe('the regular check', () => {
    const check = () => depot.api.app.get(LiveService).checkConnections();

    it('ends the connection of someone who signed out, and keeps the others', async () => {
      const cookie = await depot.api.signIn('FINANCE');
      const leaving = await open(cookie);
      const staying = await open(depot.cookies.FINANCE);
      await depot.api.http().post('/auth/logout').set('Cookie', cookie).expect(204);
      const code = closeCode(leaving.socket);
      await check();
      expect(await code).toBe(SIGNED_OUT);
      expect(staying.socket.readyState).toBe(WebSocket.OPEN);
    });

    it('drops a connection that stopped answering', async () => {
      const silent = await attempt({ cookie: depot.cookies.ADMIN, origin: ORIGIN });
      if (typeof silent === 'number') throw new Error('Refused');
      silent.pong = () => undefined;
      const code = closeCode(silent);
      await check();
      await sleep(QUIET_MS);
      await check();
      expect(await code).toBe(1006);
    });

    it('keeps people connected while the database cannot be asked', async () => {
      const { socket } = await open(depot.cookies.ADMIN);
      const sessions = depot.api.app.get(SessionsService);
      const findUser = jest.spyOn(sessions, 'findUser').mockRejectedValue(new Error('away'));
      await check();
      expect(await attempt({ cookie: depot.cookies.ADMIN, origin: ORIGIN })).toBe(503);
      findUser.mockRestore();
      await sleep(QUIET_MS);
      expect(socket.readyState).toBe(WebSocket.OPEN);
    });
  });

  it('listens again after losing the database, and tells pages to catch up', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation();
    const admin = await open(depot.cookies.ADMIN);
    await depot.db.execute(
      sql`select pg_terminate_backend(pid) from pg_stat_activity where query = 'listen changes'`,
    );
    await until(() => admin.heard.length > 0);
    expect(admin.heard).toEqual(['{"changed":"everything"}']);
    await depot.placed();
    await until(() => admin.heard.length > 1);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
