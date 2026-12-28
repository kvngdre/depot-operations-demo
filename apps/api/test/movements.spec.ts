import type { MovementPage, MovementResponse } from '../src/stock/movements.dto';
import { codeOf, type Depot, startDepot } from './depot';

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE);
const brief = (rows: MovementResponse[]) => rows.map(({ type, litres }) => [type, litres]);
const messageOf = (response: { body: unknown }) => (response.body as { message: string }).message;

describe('receipts and adjustments', () => {
  let depot: Depot;

  beforeAll(async () => {
    depot = await startDepot();
  });
  afterAll(() => depot.stop());

  const received = async (tankId: string, litres: number, at?: Date) =>
    (await depot.receipt(tankId, litres, at).expect(201)).body as MovementResponse[];

  it('adds a receipt, and keeps when it happened apart from when it was entered', async () => {
    const tank = await depot.tank(10_000);
    const at = ago(90);
    const started = Date.now();
    const [receipt, ...others] = await received(tank.id, 33_000, at);

    expect(others).toEqual([]);
    expect(receipt).toMatchObject({ type: 'RECEIPT', litres: 33_000, reference: 'GRN-1' });
    expect(receipt!.occurredAt).toBe(at.toISOString());
    expect(Math.abs(new Date(receipt!.enteredAt).getTime() - started)).toBeLessThan(MINUTE);
    expect(await depot.stock(tank.id)).toBe(43_000);
  });

  it('lists the ledger newest first, a page at a time', async () => {
    const tank = await depot.tank(10_000);
    for (const litres of [1, 2, 3]) await received(tank.id, litres);
    const page = async (query: string) =>
      (await depot.get('FINANCE', `/stock/movements?tankId=${tank.id}&limit=2${query}`).expect(200))
        .body as MovementPage;
    const first = await page('');
    expect(first.items.map((row) => row.litres)).toEqual([3, 2]);
    const second = await page(`&cursor=${first.nextCursor}`);
    expect(second.items.map((row) => row.litres)).toEqual([1, 10_000]);
    expect(second.nextCursor).toBeNull();
  });

  it('refuses a receipt or an adjustment from the future', async () => {
    const tank = await depot.tank(10_000);
    const soon = new Date(Date.now() + 2 * MINUTE);
    const receipt = await depot.receipt(tank.id, 100, soon).expect(409);
    const adjustment = await depot.adjustment(tank.id, -100, soon).expect(409);
    expect([codeOf(receipt), codeOf(adjustment)]).toEqual(['EVENT_IN_FUTURE', 'EVENT_IN_FUTURE']);
    expect(await depot.stock(tank.id)).toBe(10_000);
  });

  it('refuses an event from before the tank’s records begin', async () => {
    const tank = await depot.tank(10_000);
    const response = await depot.receipt(tank.id, 100, ago(3 * 24 * 60)).expect(409);
    expect(codeOf(response)).toBe('BEFORE_OPENING');
  });

  it.each([
    { litres: 0 },
    { litres: 1.5 },
    { occurredAt: '2026-01-05T09:00:00' },
    { occurredAt: undefined },
    { reference: ' ' },
  ])('rejects a receipt with %j', async (wrong) => {
    const tank = await depot.tank(10_000);
    const good = {
      tankId: tank.id,
      litres: 5,
      reference: 'GRN',
      occurredAt: ago(1).toISOString(),
    };
    await depot.post('OPERATIONS', '/stock/receipts', { ...good, ...wrong }).expect(400);
  });

  it('rejects an adjustment without a reason, or of zero', async () => {
    const tank = await depot.tank(10_000);
    const good = {
      tankId: tank.id,
      litres: -5,
      reason: 'Spill',
      occurredAt: ago(1).toISOString(),
    };
    for (const wrong of [{ reason: '  ' }, { litres: 0 }]) {
      await depot.post('ADMIN', '/stock/adjustments', { ...good, ...wrong }).expect(400);
    }
  });

  it('refuses more than the tank can hold, but allows exactly that', async () => {
    const tank = await depot.tank(990_000);
    const response = await depot.receipt(tank.id, 10_001).expect(409);
    expect(messageOf(response)).toBe(
      `${tank.code} has room for 10,000 litres, and this would add 10,001.`,
    );
    expect(codeOf(await depot.adjustment(tank.id, 10_001).expect(409))).toBe('TANK_TOO_FULL');
    await received(tank.id, 10_000);
  });

  describe('protecting stock reserved for loading trucks', () => {
    it('allows an adjustment down to the reserved volume, and no further', async () => {
      const tank = await depot.tank(45_000);
      await depot.loading({ tankId: tank.id });
      const response = await depot.adjustment(tank.id, -5_001).expect(409);
      expect(messageOf(response)).toBe(
        `${tank.code} has 45,000 litres, and 40,000 are reserved for trucks loading now. At most 5,000 can be removed.`,
      );
      await depot.adjustment(tank.id, -5_000).expect(201);
      expect(await depot.stock(tank.id)).toBe(40_000);
    });

    it('refuses a receipt correction that would take reserved stock', async () => {
      const tank = await depot.tank(10_000);
      const [receipt] = await received(tank.id, 33_000);
      await depot.loading({ tankId: tank.id });
      const response = await depot.correctReceipt(receipt!.id, 29_999).expect(409);
      expect(codeOf(response)).toBe('STOCK_NOT_AVAILABLE');
      await depot.correctReceipt(receipt!.id, 30_000).expect(200);
    });

    it.each([1, 2, 3, 4, 5])(
      'lets only one of an adjustment and a loading start take the same stock (round %i)',
      async () => {
        const tank = await depot.tank(45_000);
        const visit = await depot.arrived({ tankId: tank.id });
        const [start, adjustment] = await Promise.all([
          depot.tryAct(visit.id, 'start-loading'),
          depot.adjustment(tank.id, -10_000),
        ]);
        expect([start.status, adjustment.status]).toEqual(
          start.status === 200 ? [200, 409] : [409, 201],
        );
      },
    );

    it('makes an adjustment wait for the tank, then decides on the new total', async () => {
      const tank = await depot.tank(45_000);
      const response = await depot.whileTankLocked(
        tank.id,
        async () => depot.adjustment(tank.id, -10_000),
        (movement) => movement(-40_000),
      );
      expect(codeOf(response)).toBe('STOCK_NOT_AVAILABLE');
      expect(await depot.stock(tank.id)).toBe(5_000);
    });
  });

  describe('an event that a dip had already measured', () => {
    it('refuses a spill from before the dip, so it is not counted twice', async () => {
      const tank = await depot.tank(100_000);
      const spilledAt = ago(30);
      // The spill is already missing from the reading.
      const dip = await depot.dipped(tank.id, 98_000);
      expect(dip).toMatchObject({ varianceLitres: -2_000, status: 'OPEN' });

      const response = await depot.adjustment(tank.id, -2_000, spilledAt).expect(409);
      expect(codeOf(response)).toBe('MEASURED_BY_DIP');
      expect(messageOf(response)).toMatch(
        /The dip already measured it, so recording it here would count it twice\. Explain it when closing the variance/,
      );

      await depot.close(dip.id, 'Spill at bay 2').expect(200);
      expect(await depot.stock(tank.id)).toBe(98_000);
      const after = await depot.adjustment(tank.id, -2_000, spilledAt).expect(409);
      expect(messageOf(after)).toMatch(/The stock is already right\.$/);

      expect(await depot.dipped(tank.id, 98_000)).toMatchObject({
        openingLitres: 98_000,
        varianceLitres: 0,
      });
    });

    it('accepts a spill from after the dip', async () => {
      const tank = await depot.tank(100_000);
      await depot.dipped(tank.id, 100_000);
      await depot.adjustment(tank.id, -2_000).expect(201);
      expect(await depot.dipped(tank.id, 98_000)).toMatchObject({
        adjustmentsLitres: -2_000,
        varianceLitres: 0,
      });
    });

    it.each(['open', 'closed'])(
      'saves a late receipt with an offset, and leaves the %s period as it was',
      async (state) => {
        const tank = await depot.tank(50_000);
        const deliveredAt = ago(30);
        const dip = await depot.dipped(tank.id, 83_000);
        if (state === 'closed') await depot.close(dip.id, 'Late receipt').expect(200);
        const before = await depot.period(dip.id);
        const book = await depot.stock(tank.id);

        const rows = await received(tank.id, 33_000, deliveredAt);
        expect(brief(rows)).toEqual([
          ['RECEIPT', 33_000],
          ['OFFSET', -33_000],
        ]);
        expect(rows[1]!.relatesToId).toBe(rows[0]!.id);
        expect(await depot.stock(tank.id)).toBe(book);
        expect(await depot.period(dip.id)).toEqual({ ...before, lateEntries: rows });

        if (state === 'open') await depot.close(dip.id, 'Late receipt').expect(200);
        expect(await depot.stock(tank.id)).toBe(83_000);
        expect(await depot.dipped(tank.id, 83_000)).toMatchObject({
          openingLitres: 83_000,
          receiptsLitres: 0,
          adjustmentsLitres: 0,
          varianceLitres: 0,
        });
      },
    );

    it('links a late receipt to the dip that measured it, not the latest one', async () => {
      const tank = await depot.tank(50_000);
      const deliveredAt = ago(30);
      const first = await depot.dipped(tank.id, 50_000);
      const second = await depot.dipped(tank.id, 50_000);
      await received(tank.id, 33_000, deliveredAt);
      expect((await depot.period(first.id)).lateEntries).toHaveLength(2);
      expect((await depot.period(second.id)).lateEntries).toEqual([]);
    });

    it('accepts a late receipt into a full tank, because it changes nothing', async () => {
      const tank = await depot.tank(1_000_000);
      const deliveredAt = ago(30);
      await depot.dipped(tank.id, 1_000_000);
      await received(tank.id, 33_000, deliveredAt);
      expect(await depot.stock(tank.id)).toBe(1_000_000);
    });
  });

  describe('correcting a receipt', () => {
    const corrected = async (id: number, litres: number) =>
      (await depot.correctReceipt(id, litres).expect(200)).body as MovementResponse[];

    it('before a dip: adds a reversal and the right figure, and the period counts the net', async () => {
      const tank = await depot.tank(50_000);
      const at = ago(30);
      const [receipt] = await received(tank.id, 33_000, at);
      const rows = await corrected(receipt!.id, 30_000);
      expect(brief(rows)).toEqual([
        ['REVERSAL', -33_000],
        ['RECEIPT', 30_000],
      ]);
      expect(rows.map((row) => row.relatesToId)).toEqual([receipt!.id, receipt!.id]);
      expect(rows.map((row) => row.occurredAt)).toEqual([at.toISOString(), at.toISOString()]);
      expect(await depot.stock(tank.id)).toBe(80_000);
      const { body } = (await depot
        .get('ADMIN', `/stock/movements?tankId=${tank.id}`)
        .expect(200)) as { body: MovementPage };
      const cancelled = body.items.filter((row) => row.reversed);
      expect(cancelled.map((row) => row.id)).toEqual([receipt!.id]);
      expect(await depot.dipped(tank.id, 80_000)).toMatchObject({
        receiptsLitres: 30_000,
        varianceLitres: 0,
      });
    });

    it.each(['open', 'closed'])(
      'after a dip whose period is %s: also adds an offset, so stock does not change',
      async (state) => {
        const tank = await depot.tank(50_000);
        const [receipt] = await received(tank.id, 33_000);
        // 30,000 litres really arrived, and the dip saw that.
        const dip = await depot.dipped(tank.id, 80_000);
        if (state === 'closed') await depot.close(dip.id).expect(200);
        const before = await depot.period(dip.id);
        const book = await depot.stock(tank.id);

        const rows = await corrected(receipt!.id, 30_000);
        expect(brief(rows)).toEqual([
          ['REVERSAL', -33_000],
          ['RECEIPT', 30_000],
          ['OFFSET', 3_000],
        ]);
        expect(await depot.stock(tank.id)).toBe(book);
        expect(await depot.period(dip.id)).toEqual({ ...before, lateEntries: rows });

        if (state === 'open') await depot.close(dip.id).expect(200);
        expect(await depot.dipped(tank.id, 80_000)).toMatchObject({
          openingLitres: 80_000,
          receiptsLitres: 0,
          varianceLitres: 0,
        });
      },
    );

    it('corrects a late receipt without changing stock', async () => {
      const tank = await depot.tank(80_000);
      const at = ago(30);
      await depot.dipped(tank.id, 80_000);
      const [late] = await received(tank.id, 33_000, at);
      const rows = await corrected(late!.id, 30_000);
      expect(brief(rows).at(-1)).toEqual(['OFFSET', 3_000]);
      expect(await depot.stock(tank.id)).toBe(80_000);
    });

    it('can cancel a receipt completely, and correct a correction', async () => {
      const tank = await depot.tank(50_000);
      const [receipt] = await received(tank.id, 33_000);
      const [, second] = await corrected(receipt!.id, 30_000);
      expect(brief(await corrected(second!.id, 0))).toEqual([['REVERSAL', -30_000]]);
      expect(await depot.stock(tank.id)).toBe(50_000);
    });

    it('lets only one of two simultaneous corrections through', async () => {
      const tank = await depot.tank(50_000);
      const [receipt] = await received(tank.id, 33_000);
      const responses = await Promise.all(
        [30_000, 31_000].map((litres) => depot.correctReceipt(receipt!.id, litres)),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(responses.map(codeOf)).toContain('ALREADY_CORRECTED');
    });

    it('refuses an unchanged figure, and anything that is not a receipt', async () => {
      const tank = await depot.tank(50_000);
      const [receipt] = await received(tank.id, 33_000);
      expect(codeOf(await depot.correctReceipt(receipt!.id, 33_000).expect(409))).toBe('NO_CHANGE');
      const adjusted = await depot.adjustment(tank.id, -5).expect(201);
      await depot.correctReceipt((adjusted.body as MovementResponse).id, 10).expect(404);
    });
  });
});
