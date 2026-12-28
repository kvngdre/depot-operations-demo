import { and, eq } from 'drizzle-orm';
import * as s from '../src/db/schema';
import type {
  ReconciliationDetail,
  ReconciliationPage,
  RunningVariance,
} from '../src/reconciliation/reconciliation.dto';
import { codeOf, type Depot, onlyOneWon, startDepot } from './depot';

const MINUTE = 60_000;

describe('reconciliation', () => {
  let depot: Depot;

  beforeAll(async () => {
    depot = await startDepot();
  });
  afterAll(() => depot.stop());

  const corrections = async (tankId: string) => {
    const rows = await depot.db
      .select()
      .from(s.stockMovements)
      .where(and(eq(s.stockMovements.tankId, tankId), eq(s.stockMovements.type, 'RECONCILIATION')));
    return rows.map((row) => row.litres);
  };
  const tolerate = (tankId: string, toleranceLitres: number) =>
    depot.db.update(s.tanks).set({ toleranceLitres }).where(eq(s.tanks.id, tankId));

  describe('the worked example', () => {
    /** 400,000 + 99,000 received - 133,000 loaded - 1,000 adjusted = 365,000. */
    const example = async () => {
      const tank = await depot.tank(400_000);
      await tolerate(tank.id, 1_500);
      for (let i = 0; i < 3; i++) await depot.receipt(tank.id, 33_000).expect(201);
      for (const litres of [33_000, 40_000, 60_000]) {
        const truckId = (await depot.truck(litres)).id;
        await depot.loaded({
          tankId: tank.id,
          truckId,
          orderId: (await depot.approved(litres)).id,
        });
      }
      await depot.adjustment(tank.id, -1_000).expect(201);
      return tank;
    };

    it.each([
      { measured: 365_000, variance: 0, posted: [] },
      { measured: 365_900, variance: 900, posted: [900] },
    ])(
      'closes by itself at $measured, within tolerance',
      async ({ measured, variance, posted }) => {
        const tank = await example();
        const dip = await depot.dipped(tank.id, measured);
        expect(dip).toMatchObject({
          openingLitres: 400_000,
          receiptsLitres: 99_000,
          loadingsLitres: 133_000,
          adjustmentsLitres: -1_000,
          expectedLitres: 365_000,
          varianceLitres: variance,
          flagged: false,
          status: 'CLOSED',
          closedBy: null,
        });
        expect(dip.movements).toHaveLength(7);
        expect(await corrections(tank.id)).toEqual(posted);
        expect((await depot.dipped(tank.id, measured)).openingLitres).toBe(measured);
        expect(await depot.stock(tank.id)).toBe(measured);
      },
    );

    it('waits for Admin and a reason at 361,600', async () => {
      const tank = await example();
      const dip = await depot.dipped(tank.id, 361_600);
      expect(dip).toMatchObject({ varianceLitres: -3_400, flagged: true, status: 'OPEN' });
      expect(await corrections(tank.id)).toEqual([]);

      await depot.close(dip.id, '   ').expect(400);
      const closed = (await depot.close(dip.id, 'Meter 2 under-read').expect(200))
        .body as ReconciliationDetail;
      expect(closed).toMatchObject({
        status: 'CLOSED',
        reason: 'Meter 2 under-read',
        varianceLitres: -3_400,
        expectedLitres: 365_000,
      });
      expect(closed.corrections.map((row) => row.litres)).toEqual([-3_400]);
      expect(await depot.stock(tank.id)).toBe(361_600);
      expect((await depot.dipped(tank.id, 361_600)).openingLitres).toBe(361_600);
    });
  });

  it.each([
    [-100, 'CLOSED'],
    [100, 'CLOSED'],
    [-101, 'OPEN'],
    [101, 'OPEN'],
  ])('with a tolerance of 100, a variance of %i is %s', async (variance, status) => {
    const tank = await depot.tank(10_000);
    expect((await depot.dipped(tank.id, 10_000 + variance)).status).toBe(status);
  });

  it('does not count a late closing correction in the next period', async () => {
    const tank = await depot.tank(10_000);
    const first = await depot.dipped(tank.id, 9_000);
    await depot.receipt(tank.id, 500).expect(201);
    await depot.close(first.id).expect(200);
    expect(await depot.dipped(tank.id, 9_500)).toMatchObject({
      openingLitres: 9_000,
      receiptsLitres: 500,
      adjustmentsLitres: 0,
      varianceLitres: 0,
    });
    expect(await depot.stock(tank.id)).toBe(9_500);
  });

  describe('taking a dip', () => {
    it('is refused while a truck is loading, and for more than the tank holds', async () => {
      const tank = await depot.tank(100_000);
      const visit = await depot.loading({ tankId: tank.id });
      expect(codeOf(await depot.dip(tank.id, 100_000).expect(409))).toBe('TANK_LOADING');
      await depot.act(visit.id, 'record-loading', { loadedLitres: 40_000 });
      expect(codeOf(await depot.dip(tank.id, 1_000_001).expect(409))).toBe('ABOVE_CAPACITY');
      expect(await depot.dipped(tank.id, 60_000)).toMatchObject({ varianceLitres: 0 });
    });

    it('waits for the tank, then counts what was added meanwhile', async () => {
      const tank = await depot.tank(10_000);
      const response = await depot.whileTankLocked(
        tank.id,
        async () => depot.dip(tank.id, 9_000),
        (movement) => movement(-1_000),
      );
      expect(response.body).toMatchObject({ adjustmentsLitres: -1_000, varianceLitres: 0 });
    });
  });

  describe('an open variance and available stock', () => {
    it('holds back a shortage until it is closed', async () => {
      const tank = await depot.tank(45_000);
      const dip = await depot.dipped(tank.id, 39_000);
      expect(await depot.tankFigures(tank.id)).toMatchObject({
        bookLitres: 45_000,
        shortageLitres: 6_000,
        availableLitres: 39_000,
      });
      const visit = await depot.arrived({ tankId: tank.id });
      const start = await depot.tryAct(visit.id, 'start-loading').expect(409);
      expect(codeOf(start)).toBe('INSUFFICIENT_STOCK');
      const adjustment = await depot.adjustment(tank.id, -39_001).expect(409);
      expect((adjustment.body as { message: string }).message).toBe(
        `${tank.code} has 45,000 litres, and 6,000 are missing according to a dip waiting for approval. At most 39,000 can be removed.`,
      );
      await depot.close(dip.id).expect(200);
      expect(await depot.tankFigures(tank.id)).toMatchObject({
        bookLitres: 39_000,
        shortageLitres: 0,
        availableLitres: 39_000,
      });
    });

    it('does not offer a surplus until it is closed', async () => {
      const tank = await depot.tank(39_000);
      const dip = await depot.dipped(tank.id, 45_000);
      expect((await depot.tankFigures(tank.id)).availableLitres).toBe(39_000);
      await depot.close(dip.id).expect(200);
      expect((await depot.tankFigures(tank.id)).availableLitres).toBe(45_000);
    });
  });

  describe('who may close a variance', () => {
    it('refuses whoever recorded the dip, even after they become an Admin', async () => {
      const tank = await depot.tank(10_000);
      const dip = await depot.dipped(tank.id, 9_000);
      const setRole = (role: 'ADMIN' | 'OPERATIONS') =>
        depot.db.update(s.users).set({ role }).where(eq(s.users.id, depot.ids.OPERATIONS));
      await setRole('ADMIN');
      try {
        const response = await depot
          .post('OPERATIONS', `/reconciliations/${dip.id}/close`, { reason: 'Fine' })
          .expect(409);
        expect(codeOf(response)).toBe('OWN_DIP');
      } finally {
        await setRole('OPERATIONS');
      }
      expect((await depot.period(dip.id)).status).toBe('OPEN');
    });

    it('also refuses whoever recorded a reading that was since replaced', async () => {
      const tank = await depot.tank(10_000);
      const dip = await depot.dipped(tank.id, 9_000);
      const response = await depot.replaceDip(dip.id, 9_100).expect(200);
      const { id } = response.body as ReconciliationDetail;
      // As if Admin had taken the first reading while working in Operations.
      await depot.db.execute(
        `alter table reconciliations disable trigger reconciliations_protected`,
      );
      await depot.db
        .update(s.reconciliations)
        .set({ dippedBy: depot.ids.ADMIN })
        .where(eq(s.reconciliations.id, dip.id));
      await depot.db.execute(
        `alter table reconciliations enable trigger reconciliations_protected`,
      );
      expect(codeOf(await depot.close(id).expect(409))).toBe('OWN_DIP');
    });

    it.each([1, 2, 3])('closes once when two people try together (round %i)', async () => {
      const tank = await depot.tank(10_000);
      const dip = await depot.dipped(tank.id, 9_000);
      const responses = await Promise.all([depot.close(dip.id, 'A'), depot.close(dip.id, 'B')]);
      expect(onlyOneWon(responses)).toBe('NOT_OPEN');
      expect(await corrections(tank.id)).toEqual([-1_000]);
    });
  });

  describe('replacing a wrong reading', () => {
    const replaced = async (id: string, measured: number) =>
      (await depot.replaceDip(id, measured).expect(200)).body as ReconciliationDetail;

    it('keeps the original, reverses its correction, and waits for Admin within tolerance', async () => {
      const tank = await depot.tank(10_000);
      const wrong = await depot.dipped(tank.id, 9_000);
      await depot.close(wrong.id).expect(200);
      expect(await depot.stock(tank.id)).toBe(9_000);

      const right = await replaced(wrong.id, 9_950);
      expect(right).toMatchObject({
        status: 'OPEN',
        flagged: false,
        expectedLitres: 10_000,
        varianceLitres: -50,
        dippedAt: wrong.dippedAt,
        replacesId: wrong.id,
        replacementReason: 'Misread',
      });
      expect(await depot.stock(tank.id)).toBe(10_000);

      const original = await depot.period(wrong.id);
      expect(original).toMatchObject({
        status: 'REPLACED',
        measuredLitres: 9_000,
        reason: 'Meter under-read',
        replacedById: right.id,
      });
      expect(original.corrections.map((row) => row.litres)).toEqual([-1_000, 1_000]);

      await depot.close(right.id).expect(200);
      expect(await depot.stock(tank.id)).toBe(9_950);
      expect(await depot.dipped(tank.id, 9_950)).toMatchObject({
        openingLitres: 9_950,
        receiptsLitres: 0,
        adjustmentsLitres: 0,
        varianceLitres: 0,
      });
    });

    it('keeps the period’s movements, and leaves later ones for the next period', async () => {
      const tank = await depot.tank(10_000);
      await depot.receipt(tank.id, 1_000).expect(201);
      const wrong = await depot.dipped(tank.id, 10_000);
      await depot.receipt(tank.id, 700).expect(201);
      const right = await replaced(wrong.id, 11_000);
      expect(right).toMatchObject({ receiptsLitres: 1_000, varianceLitres: 0 });
      expect(right.movements).toEqual(wrong.movements);
      expect(await depot.dipped(tank.id, 11_700)).toMatchObject({
        openingLitres: 11_000,
        receiptsLitres: 700,
        varianceLitres: 0,
      });
    });

    it('still shows a late receipt that was linked to the replaced reading', async () => {
      const tank = await depot.tank(10_000);
      const deliveredAt = new Date(Date.now() - 30 * MINUTE);
      const wrong = await depot.dipped(tank.id, 15_000);
      await depot.receipt(tank.id, 6_000, deliveredAt).expect(201);
      expect((await replaced(wrong.id, 16_000)).lateEntries).toHaveLength(2);
    });

    it('is refused for any reading but the latest', async () => {
      const tank = await depot.tank(10_000);
      const first = await depot.dipped(tank.id, 9_000);
      const second = await depot.dipped(tank.id, 9_000);
      expect(codeOf(await depot.replaceDip(first.id, 9_500).expect(409))).toBe('NOT_LATEST_DIP');
      await replaced(second.id, 9_100);
      const again = await depot.replaceDip(second.id, 9_200).expect(409);
      expect((again.body as { message: string }).message).toMatch(/already been replaced/);
    });

    it('is refused when it would leave less than has since been taken', async () => {
      const tank = await depot.tank(50_000);
      const dip = await depot.dipped(tank.id, 50_000);
      await depot.loaded({ tankId: tank.id });
      expect(codeOf(await depot.replaceDip(dip.id, 39_999).expect(409))).toBe('READING_TOO_LOW');
      expect((await depot.period(dip.id)).status).toBe('CLOSED');
      await replaced(dip.id, 40_000);
    });

    it('is refused when the tank could not hold it with what has since arrived', async () => {
      const tank = await depot.tank(900_000);
      const dip = await depot.dipped(tank.id, 900_000);
      await depot.receipt(tank.id, 100_000).expect(201);
      expect(codeOf(await depot.replaceDip(dip.id, 900_001).expect(409))).toBe('TANK_TOO_FULL');
    });

    it('is refused while a truck is loading, and for an unchanged reading', async () => {
      const tank = await depot.tank(50_000);
      const dip = await depot.dipped(tank.id, 50_000);
      expect(codeOf(await depot.replaceDip(dip.id, 50_000).expect(409))).toBe('NO_CHANGE');
      await depot.loading({ tankId: tank.id });
      expect(codeOf(await depot.replaceDip(dip.id, 49_000).expect(409))).toBe('TANK_LOADING');
    });
  });

  it('lists periods newest first, by tank and by status, a page at a time', async () => {
    const tank = await depot.tank(10_000);
    const ids: string[] = [];
    for (const measured of [9_000, 9_000, 8_000]) {
      ids.push((await depot.dipped(tank.id, measured)).id);
    }
    const list = async (query: string) =>
      (await depot.get('FINANCE', `/reconciliations?tankId=${tank.id}${query}`).expect(200))
        .body as ReconciliationPage;
    const first = await list('&limit=2');
    expect(first.items.map((row) => row.id)).toEqual([ids[2], ids[1]]);
    const second = await list(`&limit=2&cursor=${first.nextCursor}`);
    expect(second.items.map((row) => row.id)).toEqual([ids[0]]);
    expect(second.nextCursor).toBeNull();
    expect((await list('&status=OPEN')).items.map((row) => row.id)).toEqual([ids[2], ids[0]]);
  });

  it('adds up the last ten periods, including those that closed by themselves', async () => {
    const tank = await depot.tank(10_000);
    const running = async () => {
      const response = await depot.get('FINANCE', '/reconciliations/running-variance').expect(200);
      return (response.body as RunningVariance[]).find((row) => row.tankId === tank.id);
    };
    expect(await running()).toMatchObject({ periods: 0, shortPeriods: 0, totalLitres: 0 });

    // The first is outside the last ten. The rest are each within the tolerance of 100.
    let measured = 9_000;
    await depot.dipped(tank.id, measured);
    for (let i = 0; i < 9; i++) await depot.dipped(tank.id, (measured -= 60));
    const last = await depot.dipped(tank.id, (measured += 20));
    expect(await running()).toMatchObject({ periods: 10, shortPeriods: 9, totalLitres: -520 });

    // A replaced reading gives way to the new one.
    await depot.replaceDip(last.id, measured - 100).expect(200);
    expect(await running()).toMatchObject({ periods: 10, shortPeriods: 10, totalLitres: -620 });
  });
});
