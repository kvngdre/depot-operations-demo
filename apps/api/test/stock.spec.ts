import { createDatabase } from '../src/db/client';
import { sql } from 'drizzle-orm';
import { TEST_OWNER_URL } from './database-urls';
import { codeOf, type Depot, onlyOneWon, startDepot } from './depot';

const LOAD = 40_000;
const record = { loadedLitres: LOAD };

describe('stock and loading', () => {
  let depot: Depot;

  beforeAll(async () => {
    depot = await startDepot();
  });
  afterAll(() => depot.stop());

  /** Two trucks that have arrived at different bays, to load from the same tank. */
  const twoArrived = async (tankId: string) => [
    await depot.arrived({ tankId }),
    await depot.arrived({ tankId }),
  ];

  describe('reserving stock when loading starts', () => {
    // Repeated, because one lucky ordering proves little about a race.
    it.each([1, 2, 3, 4, 5])(
      'lets one of two trucks start at the same moment when there is stock for one (round %i)',
      async () => {
        const tank = await depot.tank(LOAD * 2 - 1);
        const visits = await twoArrived(tank.id);
        const responses = await Promise.all(
          visits.map((visit) => depot.tryAct(visit.id, 'start-loading')),
        );

        expect(onlyOneWon(responses)).toBe('INSUFFICIENT_STOCK');
        const loser = visits[responses.findIndex((response) => response.status === 409)]!;
        expect((await depot.visitRow(loser.id)).status).toBe('ARRIVED');
        expect((await depot.audit(loser.id)).map((entry) => entry.action)).toEqual([
          'visit.scheduled',
          'visit.arrived',
        ]);
      },
    );

    it('lets both start when there is stock for both, and both finish', async () => {
      const tank = await depot.tank(LOAD * 2);
      const visits = await twoArrived(tank.id);
      for (const [action, body] of [
        ['start-loading', undefined],
        ['record-loading', record],
      ] as const) {
        const responses = await Promise.all(
          visits.map((visit) => depot.tryAct(visit.id, action, body)),
        );
        expect(responses.map((response) => response.status)).toEqual([200, 200]);
      }
      expect(await depot.stock(tank.id)).toBe(0);
    });

    it('says how much is available and how much is needed', async () => {
      const tank = await depot.tank(12_000);
      const visit = await depot.arrived({ tankId: tank.id });
      const response = await depot.tryAct(visit.id, 'start-loading').expect(409);
      expect(response.body).toMatchObject({
        message: `${tank.code} has 12,000 litres available; this order needs 40,000.`,
      });
    });

    it('counts a load once: as a reservation while loading, then as a movement', async () => {
      const tank = await depot.tank(LOAD * 2);
      const [first, second] = await twoArrived(tank.id);
      const shown = async () => {
        const { body } = (await depot.get('OPERATIONS', '/tanks').expect(200)) as {
          body: {
            id: string;
            bookLitres: number;
            reservedLitres: number;
            availableLitres: number;
          }[];
        };
        const row = body.find((item) => item.id === tank.id)!;
        return [row.bookLitres, row.reservedLitres, row.availableLitres];
      };
      expect(await shown()).toEqual([80_000, 0, 80_000]);
      await depot.act(first!.id, 'start-loading');
      expect(await shown()).toEqual([80_000, 40_000, 40_000]);
      await depot.act(first!.id, 'record-loading', record);
      expect(await shown()).toEqual([40_000, 0, 40_000]);
      await depot.act(second!.id, 'start-loading');
      expect(await shown()).toEqual([40_000, 40_000, 0]);
    });

    it('waits for the tank lock, then uses the stock as it is after the wait', async () => {
      const tank = await depot.tank(LOAD);
      const visit = await depot.arrived({ tankId: tank.id });
      const response = await depot.whileTankLocked(
        tank.id,
        async () => depot.tryAct(visit.id, 'start-loading'),
        (movement) => movement(-1),
      );
      expect([response.status, codeOf(response)]).toEqual([409, 'INSUFFICIENT_STOCK']);
    });
  });

  describe('recording a load', () => {
    it('takes exactly the last litre, but not one more', async () => {
      const tank = await depot.tank(LOAD);
      const visit = await depot.loading({ tankId: tank.id });
      await depot.adjust(tank.id, -1);
      const short = await depot.tryAct(visit.id, 'record-loading', record).expect(409);
      expect(codeOf(short)).toBe('INSUFFICIENT_STOCK');
      expect(await depot.loadings(tank.id)).toEqual([]);

      await depot.adjust(tank.id, 1);
      await depot.act(visit.id, 'record-loading', record);
      expect(await depot.stock(tank.id)).toBe(0);
    });

    it('lets one of two simultaneous loads through if stock fell after both had started', async () => {
      const tank = await depot.tank(LOAD * 2);
      const visits = await twoArrived(tank.id);
      for (const visit of visits) await depot.act(visit.id, 'start-loading');
      await depot.adjust(tank.id, -LOAD);

      const responses = await Promise.all(
        visits.map((visit) => depot.tryAct(visit.id, 'record-loading', record)),
      );
      expect(onlyOneWon(responses)).toBe('INSUFFICIENT_STOCK');
      expect(await depot.loadings(tank.id)).toHaveLength(1);
      expect(await depot.stock(tank.id)).toBe(0);
    });

    it('waits for the tank lock, then uses the stock as it is after the wait', async () => {
      const tank = await depot.tank(LOAD);
      const visit = await depot.loading({ tankId: tank.id });
      const response = await depot.whileTankLocked(
        tank.id,
        async () => depot.tryAct(visit.id, 'record-loading', record),
        (movement) => movement(-1),
      );
      expect([response.status, codeOf(response)]).toEqual([409, 'INSUFFICIENT_STOCK']);
      expect(await depot.stock(tank.id)).toBe(LOAD - 1);
    });

    it('counts a double click once', async () => {
      const tank = await depot.tank(LOAD * 3);
      const visit = await depot.loading({ tankId: tank.id });
      const responses = await Promise.all(
        [1, 2].map(() => depot.tryAct(visit.id, 'record-loading', record)),
      );
      expect(onlyOneWon(responses)).toBe('INVALID_TRANSITION');
      expect(await depot.stock(tank.id)).toBe(LOAD * 2);
    });

    it.each([LOAD - 1, LOAD + 1])('refuses %i litres for a 40,000 litre order', async (litres) => {
      const visit = await depot.loading();
      const response = await depot.tryAct(visit.id, 'record-loading', { loadedLitres: litres });
      expect([response.status, codeOf(response)]).toEqual([409, 'VOLUME_MISMATCH']);
      expect((await depot.visitRow(visit.id)).status).toBe('LOADING');
    });

    it.each([0, -5, 1.5, '40000', null])('rejects %p as a volume', async (loadedLitres) => {
      const visit = await depot.scheduled();
      await depot.tryAct(visit.id, 'record-loading', { loadedLitres }).expect(400);
    });
  });
});

describe('when the database defaults to REPEATABLE READ', () => {
  /** Applies to the test database only, so it cannot affect anything else on the server. */
  const setDefault = async (change: string) => {
    const { db, pool } = createDatabase(TEST_OWNER_URL);
    const database = new URL(TEST_OWNER_URL).pathname.slice(1);
    await db.execute(sql.raw(`alter role depot_app in database "${database}" ${change}`));
    await pool.end();
  };
  let depot: Depot;

  beforeAll(async () => {
    await setDefault(`set default_transaction_isolation = 'repeatable read'`);
    depot = await startDepot();
  });
  afterAll(async () => {
    await setDefault('reset default_transaction_isolation');
    await depot.stop();
  });

  it('still sees stock taken while it waited, because the transaction sets its own level', async () => {
    const tank = await depot.tank(LOAD);
    const visit = await depot.loading({ tankId: tank.id });
    const response = await depot.whileTankLocked(
      tank.id,
      async () => depot.tryAct(visit.id, 'record-loading', record),
      (movement) => movement(-1),
    );
    expect([response.status, codeOf(response)]).toEqual([409, 'INSUFFICIENT_STOCK']);
  });
});
