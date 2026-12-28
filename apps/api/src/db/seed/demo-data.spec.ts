import { buildDemoData, HISTORY_DAYS } from './demo-data';

const DAY = 24 * 3_600_000;

// Includes both sides of midnight in Lagos (23:00 UTC), where "today" is easiest to get wrong.
describe.each([
  '2026-03-10T12:34:56Z',
  '2026-03-10T22:59:59Z',
  '2026-03-10T23:00:00Z',
  '2026-03-11T04:15:00Z',
  '2026-12-31T23:30:00Z',
])('demo data built at %s', (time) => {
  const now = new Date(time);
  const data = buildDemoData(now, 'hash');

  it('is identical when built again', () => {
    expect(buildDemoData(now, 'hash')).toEqual(data);
  });

  it('has the reference data and history the brief asks for', () => {
    expect(data.products.map((product) => product.code)).toEqual(['PMS', 'AGO', 'DPK']);
    expect([data.tanks.length, data.bays.length, data.trucks.length]).toEqual([4, 3, 10]);
    expect(data.reconciliations).toHaveLength(HISTORY_DAYS * data.tanks.length);
    const demoRoles = data.users.filter((user) => user.isDemo).map((user) => user.role);
    expect(demoRoles.sort()).toEqual(['ADMIN', 'CUSTOMER', 'FINANCE', 'OPERATIONS']);
  });

  it('shows trucks at every stage', () => {
    const live = data.visits.filter((v) => v.slotStart.getTime() > now.getTime() - DAY / 6);
    const stages = new Set(live.map((visit) => visit.status));
    expect([...stages].sort()).toEqual(['ARRIVED', 'DISPATCHED', 'LOADED', 'LOADING', 'SCHEDULED']);
  });

  it('records nothing in the future', () => {
    const latest = (rows: { occurredAt: Date }[]) =>
      Math.max(...rows.map((row) => row.occurredAt.getTime()));
    expect(latest(data.movements)).toBeLessThanOrEqual(now.getTime());
    expect(latest(data.orderEvents)).toBeLessThanOrEqual(now.getTime());
    expect(
      latest(data.movements.map((row) => ({ occurredAt: row.enteredAt! }))),
    ).toBeLessThanOrEqual(now.getTime());
    expect(latest(data.auditLog)).toBeLessThanOrEqual(now.getTime());
  });

  it('loads exactly what was ordered, within the capacity of the truck', () => {
    for (const visit of data.visits) {
      const truck = data.trucks.find((row) => row.id === visit.truckId)!;
      const order = data.orders.find((row) => row.id === visit.orderId)!;
      expect(order.volumeLitres).toBeLessThanOrEqual(truck.capacityLitres);
      if (visit.loadedLitres) expect(visit.loadedLitres).toBe(order.volumeLitres);
    }
  });

  it('has the stock for every truck loading now', () => {
    for (const tank of data.tanks) {
      const book = data.movements
        .filter((row) => row.tankId === tank.id)
        .reduce((litres, row) => litres + row.litres, 0);
      const reserved = data.visits
        .filter((visit) => visit.tankId === tank.id && visit.status === 'LOADING')
        .map((visit) => data.orders.find((order) => order.id === visit.orderId)!.volumeLitres)
        .reduce((litres, volume) => litres + volume, 0);
      expect(book).toBeGreaterThanOrEqual(reserved);
    }
  });

  it('has one tank with small shortages that pass one by one but add up', () => {
    const totals = data.tanks.map((tank) => {
      const last = data.reconciliations.filter((row) => row.tankId === tank.id).slice(-10);
      return {
        code: tank.code,
        allShort: last.every((row) => row.varianceLitres < 0),
        allPassed: last.every((row) => Math.abs(row.varianceLitres) <= row.toleranceLitres),
        total: last.reduce((litres, row) => litres + row.varianceLitres, 0),
        tolerance: tank.toleranceLitres,
      };
    });
    const leaking = totals.filter((tank) => tank.allShort && tank.allPassed);
    expect(leaking.map((tank) => tank.code)).toEqual(['TK-04']);
    expect(-leaking[0]!.total).toBeGreaterThan(5 * leaking[0]!.tolerance);
  });

  it('keeps every tank between empty and full after every movement', () => {
    for (const tank of data.tanks) {
      let stock = 0;
      for (const movement of data.movements.filter((row) => row.tankId === tank.id)) {
        stock += movement.litres;
        expect(stock).toBeGreaterThanOrEqual(0);
        expect(stock).toBeLessThanOrEqual(tank.capacityLitres);
      }
    }
  });

  it('chains periods, and matches each one to its ledger movements', () => {
    for (const tank of data.tanks) {
      let opening = data.movements.find(
        (m) => m.tankId === tank.id && m.type === 'OPENING',
      )!.litres;
      let after = 0;
      for (const row of data.reconciliations.filter((r) => r.tankId === tank.id)) {
        const period = data.movements.filter(
          (m, i) =>
            m.tankId === tank.id && i + 1 > row.afterMovementId && i + 1 <= row.throughMovementId,
        );
        const total = (type: string) =>
          period.filter((m) => m.type === type).reduce((litres, m) => litres + m.litres, 0);
        expect(row.openingLitres).toBe(opening);
        expect(row.receiptsLitres).toBe(total('RECEIPT'));
        expect(row.loadingsLitres).toBe(-total('LOADING'));
        expect(row.adjustmentsLitres).toBe(total('ADJUSTMENT'));
        if (after > 0) expect(row.afterMovementId).toBe(after);
        opening = row.measuredLitres;
        after = row.throughMovementId;
      }
    }
  });

  it('leaves exactly one flagged variance open', () => {
    const flagged = data.reconciliations.filter(
      (row) => Math.abs(row.varianceLitres) > row.toleranceLitres,
    );
    expect(flagged.map((row) => row.status).sort()).toEqual(['CLOSED', 'OPEN']);
    expect(data.reconciliations.filter((row) => row.status === 'OPEN')).toHaveLength(1);
  });
});
