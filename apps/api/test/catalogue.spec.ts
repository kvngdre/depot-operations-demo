import { codeOf, type Depot, startDepot } from './depot';

describe('products, tanks and trucks', () => {
  let depot: Depot;

  beforeAll(async () => {
    depot = await startDepot();
  });
  afterAll(() => depot.stop());

  it('refuses a code already in use, whatever its letter case', async () => {
    const tank = { productId: depot.productId, capacityLitres: 10, toleranceLitres: 1 };
    for (const [path, body] of [
      ['/products', { code: 'pms', name: 'Copy' }],
      ['/tanks', { code: ' tk-01 ', ...tank }],
      ['/trucks', { registration: 'demo-101', haulier: 'Copy', capacityLitres: 10 }],
    ] as const) {
      expect(codeOf(await depot.post('ADMIN', path, body).expect(409))).toBe('CODE_TAKEN');
    }
    const missing = { ...tank, code: 'TK-99', productId: '00000000-0000-4000-8000-000000000000' };
    expect(codeOf(await depot.post('ADMIN', '/tanks', missing).expect(409))).toBe(
      'PRODUCT_NOT_FOUND',
    );
  });

  it('does not let a tank change product or hold less than is in it', async () => {
    const tank = await depot.tank(5_000);
    const edit = (body: object) => depot.patch('ADMIN', `/tanks/${tank.id}`, body);
    await edit({ productId: depot.productId }).expect(400);
    expect(codeOf(await edit({ capacityLitres: 4_999 }).expect(409))).toBe('CAPACITY_BELOW_STOCK');
    await edit({ capacityLitres: 5_000 }).expect(200);
  });

  it('protects a truck and tank while a visit depends on them', async () => {
    const [truck, tank] = [await depot.truck(), await depot.tank(100_000)];
    const visit = await depot.scheduled({ truckId: truck.id, tankId: tank.id });
    const edits = [
      () => depot.patch('ADMIN', `/trucks/${truck.id}`, { capacityLitres: 10 }),
      () => depot.patch('ADMIN', `/trucks/${truck.id}`, { active: false }),
      () => depot.patch('ADMIN', `/tanks/${tank.id}`, { active: false }),
    ];
    for (const edit of edits) expect(codeOf(await edit().expect(409))).toBe('IN_USE');
    await depot.act(visit.id, 'cancel');
    for (const edit of edits) await edit().expect(200);
  });

  it('rejects bad input', async () => {
    const truck = await depot.truck();
    for (const body of [
      { capacityLitres: 1.5 },
      { capacityLitres: 0 },
      { haulier: ' ' },
      { x: 1 },
    ]) {
      await depot.patch('ADMIN', `/trucks/${truck.id}`, body).expect(400);
    }
    await depot.post('ADMIN', '/products', { code: '<b>', name: 'x' }).expect(400);
  });
});
