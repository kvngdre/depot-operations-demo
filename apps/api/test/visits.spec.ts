import { eq } from 'drizzle-orm';
import { bays, trucks, truckVisits } from '../src/db/schema';
import type { VisitResponse } from '../src/visits/visits.dto';
import { codeOf, type Depot, onlyOneWon, startDepot, TRUCK_LITRES } from './depot';

const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

describe('truck visits', () => {
  let depot: Depot;

  beforeAll(async () => {
    depot = await startDepot();
  });
  afterAll(() => depot.stop());

  const schedule = async (overrides: object) =>
    depot.post('OPERATIONS', '/visits', { ...(await depot.booking()), ...overrides });

  describe('scheduling', () => {
    it('books a one-hour slot and moves the order on', async () => {
      const slotStart = inHours(400);
      const visit = await depot.scheduled({ slotStart });
      expect(visit).toMatchObject({ status: 'SCHEDULED', slotStart });
      expect(Date.parse(String(visit.slotEnd)) - Date.parse(slotStart)).toBe(HOUR);
      expect((await depot.orderRow(visit.orderId)).status).toBe('SCHEDULED');
    });

    it('gives one bay slot to one of several trucks booking it at the same moment', async () => {
      const bayId = (await depot.bay()).id;
      const slotStart = inHours(500);
      const bodies = [];
      for (let i = 0; i < 4; i++) bodies.push(await depot.booking({ bayId, slotStart }));
      const responses = await Promise.all(
        bodies.map((body) => depot.post('OPERATIONS', '/visits', body)),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409]);
      const losers = responses.filter((response) => response.status === 409);
      expect(losers.map(codeOf)).toEqual(['BAY_TAKEN', 'BAY_TAKEN', 'BAY_TAKEN']);
    });

    it('refuses overlapping slots for a bay or truck, but allows back-to-back ones', async () => {
      const [bayId, truckId] = [(await depot.bay()).id, (await depot.truck()).id];
      await depot.scheduled({ bayId, truckId, slotStart: inHours(600) });
      const slotStart = inHours(600.5);
      expect(codeOf(await schedule({ bayId, slotStart }))).toBe('BAY_TAKEN');
      expect(codeOf(await schedule({ truckId, slotStart }))).toBe('TRUCK_TAKEN');
      await depot.scheduled({ bayId, truckId, slotStart: inHours(601.1) });
    });

    it('refuses a truck too small for the order, and accepts one that just fits', async () => {
      const order = await depot.approved(30_000);
      const small = await depot.truck(29_999);
      const response = await schedule({ orderId: order.id, truckId: small.id });
      expect([response.status, codeOf(response)]).toEqual([409, 'TRUCK_TOO_SMALL']);
      expect((await depot.orderRow(order.id)).status).toBe('APPROVED');
      await depot.scheduled({ orderId: order.id, truckId: (await depot.truck(30_000)).id });
    });

    it('refuses an order that is not paid and approved', async () => {
      for (const order of [await depot.placed(), await depot.paid()]) {
        const response = await schedule({ orderId: order.id });
        expect([response.status, codeOf(response)]).toEqual([409, 'INVALID_TRANSITION']);
      }
    });

    it('refuses the wrong product, anything out of use, and past or unclear times', async () => {
      const list = await depot.get('ADMIN', '/products').expect(200);
      const products = list.body as { id: string; code: string }[];
      const other = products.find((item) => item.code === 'PMS')!;
      const wrong = await depot
        .post('ADMIN', '/tanks', {
          code: 'TK-WRONG',
          productId: other.id,
          capacityLitres: 100,
          toleranceLitres: 1,
        })
        .expect(201);
      const wrongTank = (wrong.body as { id: string }).id;
      expect(codeOf(await schedule({ tankId: wrongTank }))).toBe('WRONG_PRODUCT');

      const [tank, truck, bay] = [await depot.tank(1), await depot.truck(), await depot.bay()];
      await depot.patch('ADMIN', `/tanks/${tank.id}`, { active: false }).expect(200);
      await depot.patch('ADMIN', `/trucks/${truck.id}`, { active: false }).expect(200);
      await depot.db.update(bays).set({ active: false }).where(eq(bays.id, bay.id));
      expect(codeOf(await schedule({ tankId: tank.id }))).toBe('TANK_UNAVAILABLE');
      expect(codeOf(await schedule({ truckId: truck.id }))).toBe('TRUCK_UNAVAILABLE');
      expect(codeOf(await schedule({ bayId: bay.id }))).toBe('BAY_UNAVAILABLE');

      expect(codeOf(await schedule({ slotStart: inHours(-0.1) }))).toBe('SLOT_IN_PAST');
      for (const slotStart of ['2099-01-01T09:00:00', '2099-01-01', 'tomorrow']) {
        expect((await schedule({ slotStart })).status).toBe(400);
      }
    });

    it('reads a Lagos time as the right moment', async () => {
      const visit = await depot.scheduled({ slotStart: '2099-01-01T09:00:00+01:00' });
      expect(visit.slotStart).toBe('2099-01-01T08:00:00.000Z');
    });
  });

  describe('one truck in a bay from LOADING until DISPATCHED', () => {
    it('lets one of two trucks start in the same bay at the same moment', async () => {
      const bayId = (await depot.bay()).id;
      const visits = [await depot.arrived({ bayId }), await depot.arrived({ bayId })];
      const responses = await Promise.all(
        visits.map((visit) => depot.tryAct(visit.id, 'start-loading')),
      );
      expect(onlyOneWon(responses)).toBe('BAY_OCCUPIED');
      const statuses = await Promise.all(visits.map((visit) => depot.visitRow(visit.id)));
      expect(statuses.map((visit) => visit.status).sort()).toEqual(['ARRIVED', 'LOADING']);
    });

    it('lets an early truck use a free bay, which then blocks the truck booked for now', async () => {
      const bayId = (await depot.bay()).id;
      const booked = await depot.arrived({ bayId, slotStart: inHours(0.01) });
      const early = await depot.arrived({ bayId, slotStart: inHours(48) });
      await depot.act(early.id, 'start-loading');
      const response = await depot.tryAct(booked.id, 'start-loading');
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        code: 'BAY_OCCUPIED',
        message: `${early.bay} is still in use by ${early.truck} (${early.orderReference}).`,
      });
    });

    it('keeps the bay occupied while a truck overruns its slot, until it is dispatched', async () => {
      const bayId = (await depot.bay()).id;
      const late = await depot.loading({ bayId });
      // Slots must be booked in the future, so move this one into the past to make it late.
      await depot.db
        .update(truckVisits)
        .set({ slotStart: new Date(inHours(-3)), slotEnd: new Date(inHours(-2)) })
        .where(eq(truckVisits.id, late.id));
      const next = await depot.arrived({ bayId, slotStart: inHours(0.01) });

      expect(codeOf(await depot.tryAct(next.id, 'start-loading'))).toBe('BAY_OCCUPIED');
      await depot.act(late.id, 'record-loading', { loadedLitres: late.volumeLitres });
      expect(codeOf(await depot.tryAct(next.id, 'start-loading'))).toBe('BAY_OCCUPIED');
      await depot.act(late.id, 'dispatch');
      await depot.act(next.id, 'start-loading');
    });
  });

  describe('status changes', () => {
    const ACTIONS = ['arrive', 'start-loading', 'record-loading', 'dispatch', 'cancel'] as const;
    const NEXT: Record<string, readonly string[]> = {
      SCHEDULED: ['arrive', 'cancel'],
      ARRIVED: ['start-loading', 'cancel'],
      LOADING: ['record-loading'],
      LOADED: ['dispatch'],
      DISPATCHED: [],
      CANCELLED: [],
    };
    const reach: Record<string, () => Promise<VisitResponse>> = {
      SCHEDULED: () => depot.scheduled(),
      ARRIVED: () => depot.arrived(),
      LOADING: () => depot.loading(),
      LOADED: () => depot.loaded(),
      DISPATCHED: async () => depot.act((await depot.loaded()).id, 'dispatch'),
      CANCELLED: async () => depot.act((await depot.scheduled()).id, 'cancel'),
    };

    it.each(Object.keys(NEXT))('refuses every action that %s does not allow', async (status) => {
      const visit = await reach[status]!();
      expect(visit.status).toBe(status);
      for (const action of ACTIONS.filter((name) => !NEXT[status]!.includes(name))) {
        const response = await depot.tryAct(visit.id, action, {
          ...(action === 'record-loading' && { loadedLitres: visit.volumeLitres }),
        });
        expect([action, response.status, codeOf(response)]).toEqual([
          action,
          409,
          'INVALID_TRANSITION',
        ]);
      }
      expect((await depot.visitRow(visit.id)).status).toBe(status);
    });

    it('fulfils the order when its truck is dispatched', async () => {
      const visit = await depot.loaded();
      await depot.act(visit.id, 'dispatch');
      const response = await depot.get('CUSTOMER', `/orders/${visit.orderId}`).expect(200);
      const order = response.body as { status: string; timeline: { type: string }[] };
      expect(order.status).toBe('FULFILLED');
      expect(order.timeline.map((event) => event.type)).toEqual([
        'PLACED',
        'PAYMENT_CONFIRMED',
        'APPROVED',
        'TRUCK_SCHEDULED',
        'TRUCK_ARRIVED',
        'LOADING_STARTED',
        'LOADED',
        'DISPATCHED',
      ]);
    });

    it('lets an order be scheduled again after its visit is cancelled', async () => {
      const visit = await depot.arrived();
      await depot.act(visit.id, 'cancel');
      expect((await depot.orderRow(visit.orderId)).status).toBe('APPROVED');
      const again = await depot.scheduled({ orderId: visit.orderId });
      expect(again.id).not.toBe(visit.id);
    });

    it.each([1, 2, 3])(
      'lets only one win when loading starts as the order is cancelled (round %i)',
      async () => {
        const visit = await depot.arrived();
        const responses = await Promise.all([
          depot.tryAct(visit.id, 'start-loading'),
          depot.post('CUSTOMER', `/orders/${visit.orderId}/cancel`),
        ]);
        expect(onlyOneWon(responses)).toBe('INVALID_TRANSITION');
        const pair = [
          (await depot.visitRow(visit.id)).status,
          (await depot.orderRow(visit.orderId)).status,
        ];
        expect(pair).toEqual(
          responses[0].status === 200 ? ['LOADING', 'SCHEDULED'] : ['CANCELLED', 'CANCELLED'],
        );
      },
    );
  });

  it('refuses to record a load on a truck that is too small, whatever was checked before', async () => {
    const truck = await depot.truck(TRUCK_LITRES);
    const visit = await depot.loading({ truckId: truck.id });
    // The API refuses this edit while the truck is in use, so make it directly.
    await depot.db.update(trucks).set({ capacityLitres: 10 }).where(eq(trucks.id, truck.id));
    const response = await depot.tryAct(visit.id, 'record-loading', {
      loadedLitres: visit.volumeLitres,
    });
    expect([response.status, codeOf(response)]).toEqual([409, 'TRUCK_TOO_SMALL']);
  });

  it('lists the visits whose slots fall in a time range', async () => {
    const visit = await depot.scheduled({ slotStart: '2098-05-01T10:00:00Z' });
    const list = async (from: string, to: string) =>
      (
        (await depot.get('OPERATIONS', `/visits?from=${from}&to=${to}`).expect(200))
          .body as VisitResponse[]
      ).map((item) => item.id);
    expect(await list('2098-05-01T10:30:00Z', '2098-05-01T12:00:00Z')).toEqual([visit.id]);
    expect(await list('2098-05-01T11:00:00Z', '2098-05-01T12:00:00Z')).toEqual([]);
  });

  it('answers 404 for a visit or order that does not exist', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await depot.tryAct(missing, 'arrive').expect(404);
    expect((await schedule({ orderId: missing })).status).toBe(404);
  });
});
