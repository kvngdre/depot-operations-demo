import type { AuditAction } from '../src/audit/audit-actions';
import { AuditService } from '../src/audit/audit.service';
import type { Role } from '../src/auth/access.decorators';
import { type Depot, startDepot } from './depot';

interface Expected {
  /** The record the entry is about. */
  entityId: string;
  entityType: string;
  by: Role;
  before: object | null;
  after: object;
}
/** Covered in users.spec.ts. */
type Elsewhere = `user.${string}`;

const created = async (depot: Depot, path: string, body: object) =>
  ((await depot.post('ADMIN', path, body).expect(201)).body as { id: string }).id;

/**
 * Performs each action and states the entry it must leave. The type makes this complete: adding an
 * audit action without a case here does not compile.
 */
const CASES: Record<Exclude<AuditAction, Elsewhere>, (depot: Depot) => Promise<Expected>> = {
  'product.created': async (depot) => ({
    entityId: await created(depot, '/products', { code: 'P1', name: 'One' }),
    entityType: 'product',
    by: 'ADMIN',
    before: null,
    after: { code: 'P1', name: 'One' },
  }),
  'product.updated': async (depot) => {
    const entityId = await created(depot, '/products', { code: 'P2', name: 'Two' });
    await depot.patch('ADMIN', `/products/${entityId}`, { name: 'New' }).expect(200);
    return {
      entityId,
      entityType: 'product',
      by: 'ADMIN',
      before: { name: 'Two' },
      after: { name: 'New' },
    };
  },
  'tank.created': async (depot) => {
    const values = { code: 'T1', capacityLitres: 100, toleranceLitres: 5 };
    return {
      entityId: await created(depot, '/tanks', { ...values, productId: depot.productId }),
      entityType: 'tank',
      by: 'ADMIN',
      before: null,
      after: { ...values, product: 'AGO' },
    };
  },
  'tank.updated': async (depot) => {
    const { id: entityId } = await depot.tank(10);
    // Capacity is sent unchanged, so it must not appear in the entry.
    const body = { toleranceLitres: 7, capacityLitres: 1_000_000 };
    await depot.patch('ADMIN', `/tanks/${entityId}`, body).expect(200);
    return {
      entityId,
      entityType: 'tank',
      by: 'ADMIN',
      before: { toleranceLitres: 100 },
      after: { toleranceLitres: 7 },
    };
  },
  'truck.created': async (depot) => {
    const body = { registration: 'R1', haulier: 'H', capacityLitres: 9 };
    return {
      entityId: await created(depot, '/trucks', body),
      entityType: 'truck',
      by: 'ADMIN',
      before: null,
      after: body,
    };
  },
  'truck.updated': async (depot) => {
    const { id: entityId } = await depot.truck();
    await depot.patch('ADMIN', `/trucks/${entityId}`, { active: false }).expect(200);
    return {
      entityId,
      entityType: 'truck',
      by: 'ADMIN',
      before: { active: true },
      after: { active: false },
    };
  },
  'order.placed': async (depot) => {
    const order = await depot.placed(12_000);
    return {
      entityId: order.id,
      entityType: 'order',
      by: 'CUSTOMER',
      before: null,
      after: {
        reference: order.reference,
        status: 'PENDING_PAYMENT',
        product: 'AGO',
        volumeLitres: 12_000,
      },
    };
  },
  'order.payment_confirmed': async (depot) => ({
    ...order((await depot.paid()).id, 'PENDING_PAYMENT', 'PAID'),
    by: 'FINANCE',
  }),
  'order.approved': async (depot) => order((await depot.approved()).id, 'PAID', 'APPROVED'),
  'order.scheduled': async (depot) =>
    order((await depot.scheduled()).orderId, 'APPROVED', 'SCHEDULED'),
  'order.unscheduled': async (depot) => {
    const { id, orderId } = await depot.scheduled();
    await depot.act(id, 'cancel');
    return order(orderId, 'SCHEDULED', 'APPROVED');
  },
  'order.fulfilled': async (depot) => {
    const { id, orderId } = await depot.loaded();
    await depot.act(id, 'dispatch');
    return order(orderId, 'SCHEDULED', 'FULFILLED');
  },
  'order.cancelled': async (depot) => {
    const { id } = await depot.placed();
    await depot.post('CUSTOMER', `/orders/${id}/cancel`).expect(200);
    return { ...order(id, 'PENDING_PAYMENT', 'CANCELLED'), by: 'CUSTOMER' };
  },
  'visit.scheduled': async (depot) => {
    const { id, orderReference, truck, bay, tank, slotStart } = await depot.scheduled();
    return {
      entityId: id,
      entityType: 'truck_visit',
      by: 'OPERATIONS',
      before: null,
      after: { status: 'SCHEDULED', order: orderReference, truck, bay, tank, slotStart },
    };
  },
  'visit.arrived': async (depot) => visit((await depot.arrived()).id, 'SCHEDULED', 'ARRIVED'),
  'visit.loading': async (depot) => visit((await depot.loading()).id, 'ARRIVED', 'LOADING'),
  'visit.loaded': async (depot) => {
    const { id } = await depot.loaded();
    const expected = visit(id, 'LOADING', 'LOADED');
    return { ...expected, after: { ...expected.after, loadedLitres: 40_000 } };
  },
  'visit.dispatched': async (depot) => {
    const { id } = await depot.loaded();
    await depot.act(id, 'dispatch');
    return visit(id, 'LOADED', 'DISPATCHED');
  },
  'visit.cancelled': async (depot) => {
    // Cancelling the order must leave an entry for its visit too.
    const { id, orderId } = await depot.scheduled();
    await depot.post('OPERATIONS', `/orders/${orderId}/cancel`).expect(200);
    return visit(id, 'SCHEDULED', 'CANCELLED');
  },
  'stock.moved': async (depot) => {
    const tank = await depot.tank(50_000);
    const { orderReference } = await depot.loaded({ tankId: tank.id });
    const [movement] = await depot.loadings(tank.id);
    return {
      entityId: String(movement!.id),
      entityType: 'stock_movement',
      by: 'OPERATIONS',
      before: null,
      after: { type: 'LOADING', litres: -40_000, tank: tank.code, order: orderReference },
    };
  },
  'receipt.corrected': async (depot) => {
    const tank = await depot.tank(0);
    const response = await depot.receipt(tank.id, 33_000).expect(201);
    const [receipt] = response.body as { id: number }[];
    await depot.correctReceipt(receipt!.id, 30_000).expect(200);
    return {
      entityId: String(receipt!.id),
      entityType: 'stock_movement',
      by: 'ADMIN',
      before: { litres: 33_000 },
      after: { litres: 30_000, reason: 'Misread note' },
    };
  },
  'tank.dipped': async (depot) => {
    const tank = await depot.tank(1_000);
    const { id, dippedAt } = await depot.dipped(tank.id, 800);
    return {
      entityId: id,
      entityType: 'reconciliation',
      by: 'OPERATIONS',
      before: null,
      after: {
        tank: tank.code,
        dippedAt,
        measuredLitres: 800,
        expectedLitres: 1_000,
        varianceLitres: -200,
        status: 'OPEN',
      },
    };
  },
  'tank.dip_replaced': async (depot) => {
    const tank = await depot.tank(1_000);
    const { id } = await depot.dipped(tank.id, 800);
    await depot.replaceDip(id, 990).expect(200);
    return {
      entityId: id,
      entityType: 'reconciliation',
      by: 'OPERATIONS',
      before: { status: 'OPEN', measuredLitres: 800 },
      after: { status: 'REPLACED', tank: tank.code, measuredLitres: 990, reason: 'Misread' },
    };
  },
  'reconciliation.closed': async (depot) => {
    const tank = await depot.tank(1_000);
    const { id } = await depot.dipped(tank.id, 800);
    await depot.close(id).expect(200);
    return {
      entityId: id,
      entityType: 'reconciliation',
      by: 'ADMIN',
      before: { status: 'OPEN' },
      after: {
        status: 'CLOSED',
        tank: tank.code,
        varianceLitres: -200,
        reason: 'Meter under-read',
      },
    };
  },
};

const change =
  (entityType: string) =>
  (entityId: string, from: string, to: string): Expected => ({
    entityId,
    entityType,
    by: 'OPERATIONS',
    before: { status: from },
    after: { status: to },
  });
const order = change('order');
const visit = change('truck_visit');

describe('audit entries', () => {
  let depot: Depot;

  beforeAll(async () => {
    depot = await startDepot();
  });
  afterAll(() => depot.stop());

  it.each(Object.keys(CASES) as (keyof typeof CASES)[])(
    '%s leaves one entry with who, what, and before and after',
    async (action) => {
      const started = Date.now();
      const { entityId, entityType, by, before, after } = await CASES[action](depot);
      const entries = (await depot.audit(entityId)).filter((entry) => entry.action === action);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ entityType, actorId: depot.ids[by] });
      // Compared exactly, so an unexpected or missing value fails.
      expect(entries[0]!.before).toEqual(before);
      expect(entries[0]!.after).toEqual(after);
      expect(Math.abs(entries[0]!.occurredAt.getTime() - started)).toBeLessThan(60_000);
    },
  );
});

describe('when an audit entry cannot be written', () => {
  it.each(['visit.loaded', 'stock.moved'] as const)(
    'a failed %s entry undoes the whole load',
    async (failing) => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called with `this` below
      const real = AuditService.prototype.record;
      const spy = jest.spyOn(AuditService.prototype, 'record');
      const depot = await startDepot();
      try {
        const tank = await depot.tank(50_000);
        const { id, orderId } = await depot.loading({ tankId: tank.id });
        spy.mockImplementation(function (this: AuditService, tx, entry) {
          if (entry.action === failing) return Promise.reject(new Error('audit failed'));
          return real.call(this, tx, entry);
        });
        await depot.tryAct(id, 'record-loading', { loadedLitres: 40_000 }).expect(500);

        expect(await depot.visitRow(id)).toMatchObject({ status: 'LOADING', loadedLitres: null });
        expect(await depot.stock(tank.id)).toBe(50_000);
        expect((await depot.audit(id)).map((entry) => entry.action)).not.toContain('visit.loaded');
        const detail = await depot.get('CUSTOMER', `/orders/${orderId}`).expect(200);
        const { timeline } = detail.body as { timeline: { type: string }[] };
        expect(timeline.at(-1)!.type).toBe('LOADING_STARTED');

        spy.mockRestore();
        await depot.act(id, 'record-loading', { loadedLitres: 40_000 });
        expect(await depot.stock(tank.id)).toBe(10_000);
      } finally {
        spy.mockRestore();
        await depot.stop();
      }
    },
  );
});
