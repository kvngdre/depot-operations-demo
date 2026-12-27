import { asc, eq } from 'drizzle-orm';
import { AuditService } from '../src/audit/audit.service';
import { createDatabase } from '../src/db/client';
import { auditLog, customers, users } from '../src/db/schema';
import { MAX_NAME_LENGTH, type UserResponse } from '../src/users/users.dto';
import { type Api, cookieOf, DEMO_PASSWORD, resetTestData, startApi } from './api-harness';
import { TEST_OWNER_URL } from './database-urls';

const PASSWORD = 'a-long-password';

describe('managing users', () => {
  const { db, pool } = createDatabase(TEST_OWNER_URL);
  let api: Api;
  let admin: string;

  beforeEach(async () => {
    await resetTestData();
    api = await startApi();
    admin = await api.signIn('ADMIN');
  });
  afterEach(() => api.stop());
  afterAll(() => pool.end());

  const post = (values: object) =>
    api
      .http()
      .post('/users')
      .set('Cookie', admin)
      .send({ email: 'new@demo.example', name: 'New User', password: PASSWORD, ...values });
  const patch = (id: string, values: object, cookie = admin) =>
    api.http().patch(`/users/${id}`).set('Cookie', cookie).send(values);
  const create = async (values: object = { role: 'FINANCE' }) =>
    (await post(values).expect(201)).body as UserResponse;
  const signIn = async (email: string) =>
    cookieOf(await api.http().post('/auth/login').send({ email, password: PASSWORD }).expect(204));
  const history = (id: string) =>
    db.select().from(auditLog).where(eq(auditLog.entityId, id)).orderBy(asc(auditLog.id));
  const actor = async (email: string) =>
    (await db.select().from(users).where(eq(users.email, email)))[0]!.id;

  it('creates a user who can sign in, and records who did it', async () => {
    const user = await create();
    await signIn(user.email);

    const [entry, ...rest] = await history(user.id);
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      actorId: await actor('admin@demo.example'),
      action: 'user.created',
      before: null,
      after: { email: user.email, role: 'FINANCE', active: true },
    });
    expect(JSON.stringify([user, entry])).not.toMatch(/argon2|password/i);
  });

  it('applies a role change to an open session at once, with before and after values', async () => {
    const user = await create();
    const session = await signIn(user.email);
    await patch(user.id, { role: 'ADMIN' }).expect(200);
    await api.http().get('/users').set('Cookie', session).expect(200);

    expect((await history(user.id)).at(-1)).toMatchObject({
      action: 'user.permissions_changed',
      before: { role: 'FINANCE' },
      after: { role: 'ADMIN' },
    });
  });

  it('ends open sessions when a user is disabled, and enabling does not revive them', async () => {
    const user = await create();
    const session = await signIn(user.email);
    await patch(user.id, { active: false }).expect(200);
    await api.http().get('/auth/me').set('Cookie', session).expect(401);
    await patch(user.id, { active: true }).expect(200);
    await api.http().get('/auth/me').set('Cookie', session).expect(401);
  });

  it('writes nothing to the log when nothing changed', async () => {
    const user = await create();
    await patch(user.id, { name: user.name, role: user.role }).expect(200);
    expect(await history(user.id)).toHaveLength(1);
  });

  it('keeps before and after values in step under simultaneous changes', async () => {
    const user = await create();
    const names = ['A', 'B', 'C', 'D', 'E'];
    await Promise.all(names.map((name) => patch(user.id, { name }).expect(200)));
    const entries = (await history(user.id)).slice(1);
    expect(entries).toHaveLength(names.length);
    let previous = user.name;
    for (const entry of entries) {
      expect(entry.before).toEqual({ name: previous });
      previous = entry.after!.name as string;
    }
  });

  it('undoes the change if its audit entry cannot be written', async () => {
    const failing = await startApi({
      customise: (builder) =>
        builder.overrideProvider(AuditService).useValue({
          record: () => Promise.reject(new Error('audit failed')),
        }),
    });
    const user = await create();
    const cookie = await failing.signIn('ADMIN');
    const { http } = failing;
    await http().patch(`/users/${user.id}`).set('Cookie', cookie).send({ name: 'X' }).expect(500);
    await http()
      .post('/users')
      .set('Cookie', cookie)
      .send({ email: 'x@demo.example', name: 'X', password: PASSWORD, role: 'ADMIN' })
      .expect(500);
    await failing.stop();

    const names = (await db.select().from(users)).map((row) => row.name);
    expect(names).toContain(user.name);
    expect(names).not.toContain('X');
  });

  describe.each(['admin', 'operations', 'finance', 'customer'])('the shared %s account', (name) => {
    const email = `${name}@demo.example`;
    const row = async () => (await db.select().from(users).where(eq(users.email, email)))[0]!;

    it('cannot be changed, even by an Admin who is not a demo account', async () => {
      const before = await row();
      const other = await create({ role: 'ADMIN' });
      for (const cookie of [admin, await signIn(other.email)]) {
        const newRole = before.role === 'FINANCE' ? 'OPERATIONS' : 'FINANCE';
        for (const change of [{ active: false }, { role: newRole }, { name: 'Changed' }]) {
          const response = await patch(before.id, change, cookie).expect(409);
          expect(response.body).toMatchObject({ code: 'DEMO_ACCOUNT' });
        }
        // No user's email or password can be changed yet. If that is ever added, demo accounts
        // must still refuse it, so this checks for refusal and not for one particular reason.
        for (const change of [{ email: 'x@demo.example' }, { password: PASSWORD }]) {
          const { status } = await patch(before.id, change, cookie);
          expect([400, 409]).toContain(status);
        }
      }

      expect(await row()).toEqual(before);
      expect(await history(before.id)).toEqual([]);
      await api.http().post('/auth/login').send({ email, password: DEMO_PASSWORD }).expect(204);
    });
  });

  it('limits the length of names, and stores markup as ordinary text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const user = await create({ role: 'FINANCE', name });
    expect(user.name).toBe(name);
    const longest = 'x'.repeat(MAX_NAME_LENGTH);
    await patch(user.id, { name: longest }).expect(200);
    await patch(user.id, { name: `${longest}x` }).expect(400);
    await post({ email: 'long@demo.example', role: 'FINANCE', name: `${longest}x` }).expect(400);
  });

  it('accepts only reserved demo emails in demo mode', async () => {
    for (const email of ['person@company.example', 'a@x.demo.example', 'a@notdemo.example']) {
      const response = await post({ email, role: 'FINANCE' }).expect(409);
      expect(response.body).toMatchObject({ code: 'DEMO_EMAIL_ONLY' });
    }

    const live = await startApi({ env: { DEMO_MODE: 'false' } });
    const login = { email: 'admin@demo.example', password: DEMO_PASSWORD };
    const cookie = cookieOf(await live.http().post('/auth/login').send(login).expect(204));
    await live
      .http()
      .post('/users')
      .set('Cookie', cookie)
      .send({ email: 'person@company.example', name: 'P', password: PASSWORD, role: 'FINANCE' })
      .expect(201);
    await live.stop();
  });

  it('stops admins changing their own permissions, but not their name', async () => {
    const user = await create({ role: 'ADMIN' });
    const session = await signIn(user.email);
    const response = await patch(user.id, { role: 'FINANCE' }, session).expect(409);
    expect(response.body).toMatchObject({ code: 'OWN_PERMISSIONS' });
    await patch(user.id, { name: 'Renamed' }, session).expect(200);
  });

  it('ties customer users, and only them, to a customer', async () => {
    const [customer] = await db.select().from(customers);
    const customerId = customer!.id;
    const missing = '00000000-0000-4000-8000-000000000000';
    const codes = [
      await post({ role: 'CUSTOMER' }).expect(409),
      await post({ role: 'FINANCE', customerId }).expect(409),
      await post({ role: 'CUSTOMER', customerId: missing }).expect(409),
    ].map((response) => (response.body as { code: string }).code);
    expect(codes).toEqual(['CUSTOMER_REQUIRED', 'CUSTOMER_NOT_ALLOWED', 'CUSTOMER_NOT_FOUND']);

    const user = await create({ role: 'CUSTOMER', customerId });
    const updated = await patch(user.id, { role: 'FINANCE' }).expect(200);
    expect(updated.body).toMatchObject({ role: 'FINANCE', customerId: null });
  });

  it('rejects a taken email in any letter case, and bad input', async () => {
    const response = await post({ email: 'ADMIN@demo.example', role: 'ADMIN' }).expect(409);
    expect(response.body).toMatchObject({ code: 'EMAIL_TAKEN' });
    await post({ role: 'ADMIN', password: 'short' }).expect(400);
    await post({ role: 'ADMIN', isDemo: true }).expect(400);
    const user = await create();
    await patch(user.id, { role: null }).expect(400);
    await patch(user.id, { name: '  ' }).expect(400);
    await patch('not-a-uuid', {}).expect(400);
    await patch('00000000-0000-4000-8000-000000000000', { name: 'X' }).expect(404);
  });
});
