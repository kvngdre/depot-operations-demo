import type { AuditPage } from '../src/audit/audit.dto';
import { createDatabase } from '../src/db/client';
import { auditLog } from '../src/db/schema';
import { type Api, resetTestData, startApi } from './api-harness';
import { TEST_OWNER_URL } from './database-urls';

describe('GET /audit-log', () => {
  const { db, pool } = createDatabase(TEST_OWNER_URL);
  let api: Api;
  let admin: string;

  beforeAll(async () => {
    await resetTestData();
    api = await startApi();
    admin = await api.signIn('ADMIN');
  });
  afterAll(async () => {
    await api.stop();
    await pool.end();
  });

  const get = (query: Record<string, string | number> = {}) =>
    api.http().get('/audit-log').query(query).set('Cookie', admin);
  const page = async (query: Record<string, string | number> = {}) =>
    (await get(query).expect(200)).body as AuditPage;

  it('pages through every entry once, newest first', async () => {
    const ids: number[] = [];
    let cursor: number | null = null;
    do {
      const result: AuditPage = await page({ limit: 100, ...(cursor && { cursor }) });
      ids.push(...result.items.map((item) => item.id));
      cursor = result.nextCursor;
    } while (cursor);
    expect(ids).toHaveLength(await db.$count(auditLog));
    expect(ids).toEqual([...new Set(ids)].sort((a, b) => b - a));
  });

  it('filters by action, record and person', async () => {
    const { items } = await page({ action: 'reconciliation.closed' });
    expect(items).toHaveLength(1);
    const [entry] = items;
    expect(entry).toMatchObject({
      actor: { role: 'ADMIN' },
      before: { status: 'OPEN' },
      after: { status: 'CLOSED' },
    });

    const record = await page({ entityType: 'reconciliation', entityId: entry!.entityId });
    expect(record.items.map((item) => item.action)).toEqual([
      'reconciliation.closed',
      'tank.dipped',
    ]);
    const byActor = await page({ actorId: entry!.actor!.id });
    expect(byActor.items.length).toBeGreaterThan(0);
    expect(byActor.items.every((item) => item.actor?.id === entry!.actor!.id)).toBe(true);
  });

  it('includes the start of a time range but not its end', async () => {
    const [newest] = (await page({ limit: 1 })).items;
    const at = String(newest!.occurredAt);
    const later = new Date(Date.parse(at) + 1).toISOString();
    expect((await page({ from: at, to: later })).items[0]!.id).toBe(newest!.id);
    expect((await page({ from: at, to: at })).items).toEqual([]);
  });

  it('rejects unknown or invalid filters instead of ignoring them', async () => {
    await get({ action: 'nope' }).expect(400);
    await get({ from: 'yesterday' }).expect(400);
    await get({ limit: 1_000 }).expect(400);
    await get({ actor: 'typo' }).expect(400);
  });

  it('offers no way to add, change or remove entries', async () => {
    for (const verb of ['post', 'put', 'patch', 'delete'] as const) {
      for (const path of ['/audit-log', '/audit-log/1']) {
        await api.http()[verb](path).set('Cookie', admin).send({}).expect(404);
      }
    }
  });
});
