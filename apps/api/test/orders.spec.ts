import { asc, eq, ne } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { customers, orders, truckVisits } from '../src/db/schema';
import type { OrderDetail, OrderPage } from '../src/orders/orders.dto';
import { cookieOf } from './api-harness';
import { codeOf, type Depot, startDepot } from './depot';

const MISSING = '00000000-0000-4000-8000-000000000000';

describe('orders', () => {
  let depot: Depot;
  let company: string;
  let otherCompany: string;
  /** Signed in as another user of the same company, and as a user of a different company. */
  let colleague: string;
  let stranger: string;

  beforeAll(async () => {
    depot = await startDepot();
    const [order] = await depot.db
      .select()
      .from(orders)
      .where(eq(orders.id, (await depot.placed()).id));
    company = order!.customerId;
    const [other] = await depot.db.select().from(customers).where(ne(customers.id, company));
    otherCompany = other!.id;

    const join = async (email: string, customerId: string) => {
      const password = 'a-long-password';
      const user = { email, password, name: 'Test', role: 'CUSTOMER', customerId };
      await depot.post('ADMIN', '/users', user).expect(201);
      const login = await depot.api.http().post('/auth/login').send({ email, password });
      return cookieOf(login);
    };
    colleague = await join('colleague@demo.example', company);
    stranger = await join('stranger@demo.example', otherCompany);
  });
  afterAll(() => depot.stop());

  const as = (cookie: string) => ({
    get: (path: string) => depot.api.http().get(path).set('Cookie', cookie),
    post: (path: string, body: object = {}) =>
      depot.api.http().post(path).set('Cookie', cookie).send(body),
  });

  describe('a customer cannot reach another customer’s orders', () => {
    /** Follows every page, so nothing can hide on a later one. */
    const listAll = async (cookie: string, filter = '') => {
      const items: OrderPage['items'] = [];
      let cursor: number | null = null;
      do {
        const path: string = `/orders?limit=7${filter}${cursor ? `&cursor=${cursor}` : ''}`;
        const page = (await as(cookie).get(path).expect(200)).body as OrderPage;
        items.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor);
      return items;
    };
    const idsOf = async (customerId: string) =>
      (
        await depot.db
          .select()
          .from(orders)
          .where(eq(orders.customerId, customerId))
          .orderBy(asc(orders.number))
      ).map((order) => order.id);

    it('list: shows each company all of its own orders and nothing else, on every page', async () => {
      for (const [cookie, customerId] of [
        [depot.cookies.CUSTOMER, company],
        [stranger, otherCompany],
      ] as const) {
        const items = await listAll(cookie);
        expect(items.map((item) => item.id).reverse()).toEqual(await idsOf(customerId));
        expect(items.length).toBeGreaterThan(7);
      }
      // Staff see everything, which proves the other orders were there to be leaked.
      expect(await listAll(depot.cookies.FINANCE)).toHaveLength(await depot.db.$count(orders));
    });

    it('list: no filter or cursor widens what a customer sees', async () => {
      expect(await listAll(stranger, `&customerId=${company}`)).toEqual([]);
      const fulfilled = await listAll(stranger, '&status=FULFILLED');
      expect(fulfilled.length).toBeGreaterThan(0);
      expect(fulfilled.every((item) => item.customer.id === otherCompany)).toBe(true);
      const page = await as(stranger).get('/orders?cursor=999999&limit=100').expect(200);
      expect(
        (page.body as OrderPage).items.every((item) => item.customer.id === otherCompany),
      ).toBe(true);
    });

    it('detail: answers exactly as if the order did not exist', async () => {
      const order = await depot.placed();
      await as(depot.cookies.CUSTOMER).get(`/orders/${order.id}`).expect(200);
      const hidden = await as(stranger).get(`/orders/${order.id}`).expect(404);
      const missing = await as(stranger).get(`/orders/${MISSING}`).expect(404);
      expect(hidden.body).toEqual(missing.body);
    });

    it('cancel: answers 404 and changes nothing', async () => {
      const order = await depot.placed();
      const hidden = await as(stranger).post(`/orders/${order.id}/cancel`).expect(404);
      const missing = await as(stranger).post(`/orders/${MISSING}/cancel`).expect(404);
      expect(hidden.body).toEqual(missing.body);
      expect((await depot.orderRow(order.id)).status).toBe('PENDING_PAYMENT');
      expect(await depot.audit(order.id)).toHaveLength(1);
    });

    it('place: the company comes from the session and cannot be chosen', async () => {
      const body = { productId: depot.productId, volumeLitres: 1_000 };
      await as(stranger)
        .post('/orders', { ...body, customerId: company })
        .expect(400);
      const placed = await as(stranger).post('/orders', body).expect(201);
      expect((placed.body as OrderDetail).customer.id).toBe(otherCompany);
    });

    it('but a colleague at the same company can see and cancel the order', async () => {
      const order = await depot.placed();
      await as(colleague).get(`/orders/${order.id}`).expect(200);
      expect((await listAll(colleague)).map((item) => item.id)).toContain(order.id);
      await as(colleague).post(`/orders/${order.id}/cancel`).expect(200);
    });
  });

  it('never shows a customer who the staff are, or anything about the tank', async () => {
    const visit = await depot.loaded();
    const response = await depot.get('CUSTOMER', `/orders/${visit.orderId}`).expect(200);
    const tank = visit.tank;
    for (const secret of [depot.ids.OPERATIONS, depot.ids.FINANCE, 'Obi', 'Femi', tank]) {
      expect(response.text).not.toContain(secret);
    }
  });

  it('limits an order to what the largest truck can carry', async () => {
    const place = (volumeLitres: unknown) =>
      depot.post('CUSTOMER', '/orders', { productId: depot.productId, volumeLitres });
    await place(60_000).expect(201);
    const response = await place(60_001).expect(409);
    expect(codeOf(response)).toBe('ORDER_TOO_LARGE');
    for (const bad of [0, -1, 1.5, '1000', null]) await place(bad).expect(400);
  });

  it('refuses a product that is not in use', async () => {
    const created = await depot.post('ADMIN', '/products', { code: 'OLD', name: 'Old' });
    const { id } = created.body as { id: string };
    await depot.patch('ADMIN', `/products/${id}`, { active: false }).expect(200);
    for (const productId of [id, MISSING]) {
      const body = { productId, volumeLitres: 1_000 };
      const response = await depot.post('CUSTOMER', '/orders', body).expect(409);
      expect(codeOf(response)).toBe('PRODUCT_UNAVAILABLE');
    }
  });

  it('must be paid before approval, and each step happens once', async () => {
    const order = await depot.placed();
    const approve = () => depot.post('OPERATIONS', `/orders/${order.id}/approve`);
    const pay = () => depot.post('FINANCE', `/orders/${order.id}/confirm-payment`);
    expect(codeOf(await approve().expect(409))).toBe('INVALID_TRANSITION');
    await pay().expect(200);
    await pay().expect(409);
    await approve().expect(200);
    await approve().expect(409);
  });

  describe('the one-time ID on an order form', () => {
    const form = () => ({
      productId: depot.productId,
      volumeLitres: 7_000,
      requestId: randomUUID(),
    });
    const send = async (cookie: string, body: object) => {
      const response = await as(cookie).post('/orders', body);
      return {
        status: response.status,
        code: codeOf(response),
        order: response.body as OrderDetail,
      };
    };

    it('returns the original order for the same ID and details, even when sent at once', async () => {
      const body = form();
      const customer = depot.cookies.CUSTOMER;
      const sent = await Promise.all([1, 2, 3].map(() => send(customer, body)));
      sent.push(await send(customer, body));
      expect(sent.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
      const original = sent[0]!.order.id;
      expect(sent.map(({ order }) => order.id)).toEqual(Array(4).fill(original));
      expect(await depot.db.$count(orders, eq(orders.requestId, body.requestId))).toBe(1);
      expect(await depot.audit(original)).toHaveLength(1);
    });

    it('refuses the same ID with a different volume or product, and keeps the original', async () => {
      const body = form();
      const { order } = await send(depot.cookies.CUSTOMER, body);
      const products = await depot.get('CUSTOMER', '/products').expect(200);
      const other = (products.body as { id: string; active: boolean }[]).find(
        (product) => product.active && product.id !== body.productId,
      )!;
      for (const change of [{ volumeLitres: 8_000 }, { productId: other.id }]) {
        const refused = await send(depot.cookies.CUSTOMER, { ...body, ...change });
        expect([refused.status, refused.code]).toEqual([409, 'ALREADY_PLACED']);
      }
      expect(await depot.db.$count(orders, eq(orders.requestId, body.requestId))).toBe(1);
      expect(await depot.orderRow(order.id)).toMatchObject({
        volumeLitres: 7_000,
        productId: body.productId,
      });
    });

    it('belongs to the company: a colleague gets the original order', async () => {
      const body = form();
      const { order } = await send(depot.cookies.CUSTOMER, body);
      expect((await send(colleague, body)).order.id).toBe(order.id);
    });

    it('belongs to the company: another company gets its own order and learns nothing', async () => {
      const body = form();
      const { order } = await send(depot.cookies.CUSTOMER, body);
      // Different details would be refused if the ID were shared between companies.
      const theirs = await send(stranger, { ...body, volumeLitres: 8_000 });
      expect(theirs.status).toBe(201);
      expect(theirs.order.id).not.toBe(order.id);
      expect(theirs.order.customer.id).toBe(otherCompany);
    });
  });

  describe('simultaneous requests for one order', () => {
    it('confirms a payment once when Finance clicks twice', async () => {
      for (let round = 0; round < 5; round++) {
        const { id } = await depot.placed();
        const responses = await Promise.all(
          [1, 2, 3].map(() => depot.post('FINANCE', `/orders/${id}/confirm-payment`)),
        );
        expect(responses.map((response) => response.status).sort()).toEqual([200, 409, 409]);
        expect(await depot.audit(id)).toHaveLength(2);
      }
    });

    it('never leaves a truck booked for an order cancelled at the same moment', async () => {
      for (let round = 0; round < 5; round++) {
        const booking = await depot.booking();
        const [scheduled, cancelled] = await Promise.all([
          depot.post('OPERATIONS', '/visits', booking),
          depot.post('CUSTOMER', `/orders/${booking.orderId}/cancel`),
        ]);
        // Either order is fine: cancelling after scheduling also cancels the visit.
        expect(cancelled.status).toBe(200);
        expect([201, 409]).toContain(scheduled.status);
        const visits = await depot.db
          .select()
          .from(truckVisits)
          .where(eq(truckVisits.orderId, booking.orderId));
        expect(visits.every((visit) => visit.status === 'CANCELLED')).toBe(true);
        expect((await depot.orderRow(booking.orderId)).status).toBe('CANCELLED');
      }
    });

    it('books one truck when two are assigned at the same moment', async () => {
      const first = await depot.booking();
      const second = await depot.booking({ orderId: first.orderId });
      const responses = await Promise.all(
        [first, second].map((body) => depot.post('OPERATIONS', '/visits', body)),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    });
  });

  it('can be cancelled up to loading, which frees the slot, but not after', async () => {
    const visit = await depot.arrived();
    const cancel = (id: string) => depot.post('OPERATIONS', `/orders/${id}/cancel`);
    await cancel(visit.orderId).expect(200);
    expect((await depot.visitRow(visit.id)).status).toBe('CANCELLED');
    await depot.scheduled({ bayId: visit.bayId, slotStart: String(visit.slotStart) });

    for (const started of [await depot.loading(), await depot.loaded()]) {
      expect(codeOf(await cancel(started.orderId).expect(409))).toBe('INVALID_TRANSITION');
    }
  });
});
