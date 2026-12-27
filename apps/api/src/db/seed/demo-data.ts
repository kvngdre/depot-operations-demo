import type { AuditAction, AuditEntityType } from '../../audit/audit-actions';
import type * as s from '../schema';
import { Random } from './random';

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert'];
type Order = Insert<typeof s.orders> & { id: string; createdAt: Date };
type Visit = Insert<typeof s.truckVisits> & { id: string };
type Event = Insert<typeof s.orderEvents> & { occurredAt: Date };
type Audit = Insert<typeof s.auditLog> & { occurredAt: Date };
type Movement = Insert<typeof s.stockMovements> & { occurredAt: Date; enteredAt?: Date };
type Reconciliation = Insert<typeof s.reconciliations> & { id: string; dippedAt: Date };
type VisitStatus = NonNullable<Visit['status']>;

const HOUR = 3_600_000;
const MINUTE = 60_000;
const DAY = 24 * HOUR;
/** Africa/Lagos is UTC+1 all year. */
const LAGOS_OFFSET = HOUR;
export const HISTORY_DAYS = 14;

const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const byTime = (a: { occurredAt: Date }, b: { occurredAt: Date }) =>
  a.occurredAt.getTime() - b.occurredAt.getTime();

/**
 * Builds all demo rows without touching the database. The same `now` always gives the same rows.
 *
 * History covers the 14 days before today. Live visits are placed around `now`, so the dashboard
 * shows trucks at every stage whatever time the reset runs.
 */
export function buildDemoData(now: Date, passwordHash: string) {
  const random = new Random(20_260_105);
  const id = () => random.uuid();

  // --- Reference data -------------------------------------------------------------------------
  const products = [
    { id: id(), code: 'PMS', name: 'Premium Motor Spirit (petrol)' },
    { id: id(), code: 'AGO', name: 'Automotive Gas Oil (diesel)' },
    { id: id(), code: 'DPK', name: 'Dual Purpose Kerosene' },
  ] as const;
  const [pms, ago, dpk] = products;

  const tanks = [
    { code: 'TK-01', productId: pms.id, capacityLitres: 1_000_000, toleranceLitres: 2_000 },
    { code: 'TK-02', productId: pms.id, capacityLitres: 1_000_000, toleranceLitres: 2_000 },
    { code: 'TK-03', productId: ago.id, capacityLitres: 750_000, toleranceLitres: 1_500 },
    { code: 'TK-04', productId: dpk.id, capacityLitres: 500_000, toleranceLitres: 1_000 },
  ].map((tank) => ({ id: id(), ...tank }));
  type Tank = (typeof tanks)[number];

  const bays = ['Bay 1', 'Bay 2', 'Bay 3'].map((code) => ({ id: id(), code }));

  const trucks = [
    33_000, 33_000, 33_000, 40_000, 40_000, 45_000, 45_000, 45_000, 60_000, 60_000,
  ].map((capacityLitres, i) => ({
    id: id(),
    registration: `DEMO-${101 + i}`,
    haulier: ['Bluecrest Haulage', 'Palmway Logistics', 'Ridgeline Transport'][i % 3]!,
    capacityLitres,
  }));
  type Truck = (typeof trucks)[number];

  const customers = [
    'Sunfield Energy (Demo)',
    'Harbourline Fuels (Demo)',
    'Greenmile Stations (Demo)',
    'Oakbridge Power (Demo)',
  ].map((name) => ({ id: id(), name }));

  const staff = (role: 'ADMIN' | 'OPERATIONS' | 'FINANCE', name: string) => ({
    id: id(),
    email: `${role.toLowerCase()}@demo.example`,
    name,
    role,
    passwordHash,
    customerId: null,
    isDemo: true,
  });
  const admin = staff('ADMIN', 'Ada Demo-Admin');
  const operations = staff('OPERATIONS', 'Obi Demo-Operations');
  const finance = staff('FINANCE', 'Femi Demo-Finance');
  const buyers = customers.map((customer, i) => ({
    id: id(),
    email: i === 0 ? 'customer@demo.example' : `buyer${i + 1}@demo.example`,
    name: ['Chidi Demo-Customer', 'Hauwa Sample', 'Tola Example', 'Emeka Placeholder'][i]!,
    role: 'CUSTOMER' as const,
    // Only the first buyer is a demo login. '!' is not a valid hash, so the others cannot sign in.
    passwordHash: i === 0 ? passwordHash : '!',
    customerId: customer.id,
    isDemo: i === 0,
  }));

  // --- Activity -------------------------------------------------------------------------------
  const orders: Order[] = [];
  const visits: Visit[] = [];
  const orderEvents: Event[] = [];
  const auditLog: Audit[] = [];
  const movements: Movement[] = [];

  const audit = (
    occurredAt: Date,
    actorId: string,
    action: AuditAction,
    [entityType, entityId]: [AuditEntityType, string],
    before: Record<string, unknown> | null,
    after: Record<string, unknown>,
  ) => auditLog.push({ occurredAt, actorId, action, entityType, entityId, before, after });

  type OrderStage = 'PENDING_PAYMENT' | 'PAID' | 'APPROVED';

  /** Places an order and takes it as far as `stage`, leaving the matching timeline and audit rows. */
  function placeOrder(placedAt: Date, productId: string, volumeLitres: number, stage: OrderStage) {
    const buyer = random.pick(buyers);
    const order: Order = {
      id: id(),
      customerId: buyer.customerId,
      productId,
      volumeLitres,
      status: 'PENDING_PAYMENT',
      placedBy: buyer.id,
      createdAt: placedAt,
      updatedAt: placedAt,
    };
    orders.push(order);
    orderEvents.push({ orderId: order.id, type: 'PLACED', occurredAt: placedAt });
    audit(placedAt, buyer.id, 'order.placed', ['order', order.id], null, {
      status: 'PENDING_PAYMENT',
      volumeLitres,
    });

    if (stage !== 'PENDING_PAYMENT') {
      const paidAt = plus(placedAt, random.int(10, 25) * MINUTE);
      Object.assign(order, { paidAt, paidBy: finance.id });
      setOrderStatus(order, 'PAID', paidAt, finance.id, 'order.payment_confirmed');
      orderEvents.push({ orderId: order.id, type: 'PAYMENT_CONFIRMED', occurredAt: paidAt });
      if (stage === 'APPROVED') {
        const approvedAt = plus(paidAt, random.int(5, 20) * MINUTE);
        Object.assign(order, { approvedAt, approvedBy: operations.id });
        setOrderStatus(order, 'APPROVED', approvedAt, operations.id, 'order.approved');
        orderEvents.push({ orderId: order.id, type: 'APPROVED', occurredAt: approvedAt });
      }
    }
    return order;
  }

  function setOrderStatus(
    order: Order,
    status: NonNullable<Order['status']>,
    at: Date,
    actorId: string,
    action: AuditAction,
  ) {
    audit(at, actorId, action, ['order', order.id], { status: order.status }, { status });
    order.status = status;
    order.updatedAt = at;
  }

  const STAGES = [
    {
      status: 'ARRIVED',
      event: 'TRUCK_ARRIVED',
      action: 'visit.arrived',
      field: 'arrivedAt',
      minute: -10,
    },
    {
      status: 'LOADING',
      event: 'LOADING_STARTED',
      action: 'visit.loading',
      field: 'loadingStartedAt',
      minute: 0,
    },
    { status: 'LOADED', event: 'LOADED', action: 'visit.loaded', field: 'loadedAt', minute: 40 },
    {
      status: 'DISPATCHED',
      event: 'DISPATCHED',
      action: 'visit.dispatched',
      field: 'dispatchedAt',
      minute: 50,
    },
  ] as const;

  /** Books a truck for a new order, then moves the visit forward until it reaches `target`. */
  function addVisit(visit: {
    tank: Tank;
    truck: Truck;
    bayId: string;
    slotStart: Date;
    target: Exclude<VisitStatus, 'CANCELLED'>;
  }) {
    const { tank, truck, bayId, slotStart, target } = visit;
    const volume = truck.capacityLitres - random.int(0, 3) * 1_000;
    const placedAt = plus(slotStart, -random.int(18, 22) * HOUR);
    const order = placeOrder(placedAt, tank.productId, volume, 'APPROVED');
    const scheduledAt = plus(order.approvedAt!, 5 * MINUTE);
    const row: Visit = {
      id: id(),
      orderId: order.id,
      truckId: truck.id,
      bayId,
      tankId: tank.id,
      slotStart,
      slotEnd: plus(slotStart, HOUR),
      status: 'SCHEDULED',
      scheduledBy: operations.id,
      createdAt: scheduledAt,
      updatedAt: scheduledAt,
    };
    visits.push(row);
    setOrderStatus(order, 'SCHEDULED', scheduledAt, operations.id, 'order.scheduled');
    orderEvents.push({ orderId: order.id, type: 'TRUCK_SCHEDULED', occurredAt: scheduledAt });
    audit(scheduledAt, operations.id, 'visit.scheduled', ['truck_visit', row.id], null, {
      status: 'SCHEDULED',
    });
    if (target === 'SCHEDULED') return;

    for (const { status, event, action, field, minute } of STAGES) {
      const at = plus(slotStart, minute * MINUTE);
      const before = { status: row.status };
      Object.assign(row, { status, [field]: at, updatedAt: at });
      orderEvents.push({ orderId: order.id, type: event, occurredAt: at });

      if (status === 'LOADED') {
        const loadedLitres = volume;
        row.loadedLitres = loadedLitres;
        movements.push({
          tankId: tank.id,
          type: 'LOADING',
          litres: -loadedLitres,
          visitId: row.id,
          recordedBy: operations.id,
          occurredAt: at,
        });
        audit(at, operations.id, action, ['truck_visit', row.id], before, {
          status,
          loadedLitres,
        });
      } else {
        audit(at, operations.id, action, ['truck_visit', row.id], before, { status });
      }
      if (status === 'DISPATCHED') {
        setOrderStatus(order, 'FULFILLED', at, operations.id, 'order.fulfilled');
      }
      if (status === target) return;
    }
  }

  // --- Two weeks of history -------------------------------------------------------------------
  const localMidnight = Math.floor((now.getTime() + LAGOS_OFFSET) / DAY) * DAY - LAGOS_OFFSET;
  /** A Lagos clock time. Day 0 is today, -1 is yesterday. */
  const clock = (day: number, hour: number) => new Date(localMidnight + day * DAY + hour * HOUR);
  const reconciliations: Reconciliation[] = [];
  /** What the dipstick last showed, which is where the next period opens. */
  const measured = new Map<string, number>();
  const periodStart = new Map<string, Date>();

  for (const tank of tanks) {
    const litres = Math.round((tank.capacityLitres * 0.7) / 1_000) * 1_000;
    const occurredAt = clock(-HISTORY_DAYS, 5);
    movements.push({
      tankId: tank.id,
      type: 'OPENING',
      litres,
      reason: 'Opening balance',
      recordedBy: admin.id,
      occurredAt,
    });
    measured.set(tank.id, litres);
    periodStart.set(tank.id, occurredAt);
  }

  for (let day = -HISTORY_DAYS; day < 0; day++) {
    for (const [i, tank] of tanks.entries()) {
      if (measured.get(tank.id)! < tank.capacityLitres * 0.45) {
        movements.push({
          tankId: tank.id,
          type: 'RECEIPT',
          litres: Math.round((tank.capacityLitres * 0.4) / 1_000) * 1_000,
          reference: `GRN-${1_000 + (day + HISTORY_DAYS) * 10 + i}`,
          recordedBy: operations.id,
          occurredAt: clock(day, 6),
          // Typed in from the delivery note a little later.
          enteredAt: plus(clock(day, 6), 35 * MINUTE),
        });
      }
    }

    // Each truck makes at most one trip a day, and every visit has its own bay and hour.
    const available = [...trucks];
    const trips = random.int(4, 6);
    for (let trip = 0; trip < trips; trip++) {
      const truck = available.splice(random.int(0, available.length - 1), 1)[0]!;
      addVisit({
        tank: tanks[(trip + day + HISTORY_DAYS) % tanks.length]!,
        truck,
        bayId: bays[trip % bays.length]!.id,
        slotStart: clock(day, 8 + Math.floor(trip / bays.length) * 3 + (trip % bays.length)),
        target: 'DISPATCHED',
      });
    }

    if (day === -5) {
      movements.push({
        tankId: tanks[0]!.id,
        type: 'ADJUSTMENT',
        litres: -1_200,
        reason: 'Line flush moved to slop tank',
        recordedBy: admin.id,
        occurredAt: clock(day, 16),
      });
    }
    for (const [i, tank] of tanks.entries()) closeDay(day, tank, i);
  }

  /** The evening dip: compares measured stock with the period's movements. */
  function closeDay(day: number, tank: Tank, tankIndex: number) {
    const dippedAt = plus(clock(day, 18), tankIndex * 5 * MINUTE);
    const from = periodStart.get(tank.id)!;
    const litresOf = (type: Movement['type']) =>
      sum(
        movements
          .filter((m) => m.tankId === tank.id && m.type === type)
          .filter((m) => m.occurredAt > from && m.occurredAt <= dippedAt)
          .map((m) => m.litres),
      );
    const openingLitres = measured.get(tank.id)!;
    const receiptsLitres = litresOf('RECEIPT');
    const loadingsLitres = -litresOf('LOADING');
    const adjustmentsLitres = litresOf('ADJUSTMENT');
    const expectedLitres = openingLitres + receiptsLitres - loadingsLitres + adjustmentsLitres;

    // One old variance was reviewed and closed. Yesterday's is still open for the demo Admin.
    const reviewed = day === -8 && tank.code === 'TK-03';
    const open = day === -1 && tank.code === 'TK-02';
    const limit = Math.floor(tank.toleranceLitres / 4);
    const usual = random.int(-limit, limit);
    // TK-04 loses a little every day. Each period passes on its own, but together they add up.
    const slowLeak = tank.code === 'TK-04' ? -500 - Math.abs(usual) : usual;
    const varianceLitres = open ? -6_850 : reviewed ? -3_400 : slowLeak;
    const measuredLitres = expectedLitres + varianceLitres;

    const reason = reviewed ? 'Meter on Bay 2 under-read. Recalibrated and retested.' : null;
    const closedAt = open ? null : reviewed ? clock(day + 1, 9) : dippedAt;
    const reconciliation: Reconciliation = {
      id: id(),
      tankId: tank.id,
      // Filled in once every movement has its final position in the ledger.
      afterMovementId: 0,
      throughMovementId: 0,
      dippedAt,
      recordedAt: dippedAt,
      dippedBy: operations.id,
      openingLitres,
      receiptsLitres,
      loadingsLitres,
      adjustmentsLitres,
      expectedLitres,
      measuredLitres,
      varianceLitres,
      toleranceLitres: tank.toleranceLitres,
      status: open ? 'OPEN' : 'CLOSED',
      reason,
      closedAt,
      closedBy: reviewed ? admin.id : null,
    };
    reconciliations.push(reconciliation);
    const entity: [AuditEntityType, string] = ['reconciliation', reconciliation.id];
    audit(dippedAt, operations.id, 'tank.dipped', entity, null, {
      measuredLitres,
      varianceLitres,
      status: reviewed ? 'OPEN' : reconciliation.status,
    });
    if (reviewed) {
      audit(
        closedAt!,
        admin.id,
        'reconciliation.closed',
        entity,
        { status: 'OPEN' },
        {
          status: 'CLOSED',
          reason,
        },
      );
    }
    if (closedAt && varianceLitres !== 0) {
      movements.push({
        tankId: tank.id,
        type: 'RECONCILIATION',
        litres: varianceLitres,
        reconciliationId: reconciliation.id,
        reason,
        recordedBy: reviewed ? admin.id : operations.id,
        occurredAt: plus(closedAt, 1_000),
      });
    }
    measured.set(tank.id, measuredLitres);
    periodStart.set(tank.id, dippedAt);
  }

  // --- Live visits around now -----------------------------------------------------------------
  const thisHour = new Date(Math.floor(now.getTime() / HOUR) * HOUR);
  const live: [bay: number, hour: number, target: Exclude<VisitStatus, 'CANCELLED'>][] = [
    [0, -3, 'DISPATCHED'],
    [1, -2, 'DISPATCHED'],
    [0, -1, 'LOADED'],
    [1, 0, 'LOADING'],
    [2, 0, 'ARRIVED'],
    [0, 1, 'SCHEDULED'],
    [1, 2, 'SCHEDULED'],
    [2, 3, 'SCHEDULED'],
  ];
  for (const [i, [bay, hour, target]] of live.entries()) {
    addVisit({
      tank: tanks[i % tanks.length]!,
      truck: trucks[i]!,
      bayId: bays[bay]!.id,
      slotStart: plus(thisHour, hour * HOUR),
      target,
    });
  }

  // Orders still waiting for someone, so Finance and Operations have work to do in the demo.
  const waiting: OrderStage[] = [
    'PENDING_PAYMENT',
    'PENDING_PAYMENT',
    'PENDING_PAYMENT',
    'PAID',
    'PAID',
    'APPROVED',
    'APPROVED',
  ];
  for (const [i, stage] of waiting.entries()) {
    const volume = random.int(20, 45) * 1_000;
    placeOrder(plus(now, -(i + 1) * 70 * MINUTE), random.pick(products).id, volume, stage);
  }
  const cancelledAt = plus(now, -4 * HOUR);
  const cancelled = placeOrder(plus(now, -10 * HOUR), ago.id, 33_000, 'PENDING_PAYMENT');
  setOrderStatus(cancelled, 'CANCELLED', cancelledAt, cancelled.placedBy, 'order.cancelled');
  cancelled.cancelledAt = cancelledAt;
  orderEvents.push({ orderId: cancelled.id, type: 'CANCELLED', occurredAt: cancelledAt });

  // --- Put history in time order, as it would have been written -------------------------------
  movements.sort(byTime);
  orderEvents.sort(byTime);
  orders.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  // The tables start at 1 after a reset, so a movement's id is its position in this list.
  const previous = new Map<string, number>();
  for (const [i, movement] of movements.entries()) {
    if (movement.type === 'OPENING') previous.set(movement.tankId, i + 1);
  }
  for (const row of reconciliations) {
    row.afterMovementId = previous.get(row.tankId)!;
    const last = movements.findLastIndex(
      (m) => m.tankId === row.tankId && m.occurredAt <= row.dippedAt,
    );
    row.throughMovementId = last + 1;
    previous.set(row.tankId, row.throughMovementId);
  }
  for (const [i, movement] of movements.entries()) {
    movement.enteredAt ??= movement.occurredAt;
    const entity: [AuditEntityType, string] = ['stock_movement', String(i + 1)];
    const { type, litres, tankId } = movement;
    audit(movement.enteredAt, movement.recordedBy, 'stock.moved', entity, null, {
      type,
      litres,
      tank: tanks.find((tank) => tank.id === tankId)!.code,
    });
  }
  auditLog.sort(byTime);

  return {
    products: [...products],
    tanks,
    bays,
    trucks,
    customers,
    users: [admin, operations, finance, ...buyers],
    orders,
    visits,
    orderEvents,
    reconciliations,
    movements,
    auditLog,
  };
}
