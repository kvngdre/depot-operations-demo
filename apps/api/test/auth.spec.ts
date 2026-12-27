import { eq } from 'drizzle-orm';
import { MAX_FAILURES } from '../src/auth/login-limiter';
import { createDatabase } from '../src/db/client';
import { sessions, users } from '../src/db/schema';
import { type Api, cookieOf, DEMO_PASSWORD, resetTestData, startApi } from './api-harness';
import { TEST_OWNER_URL } from './database-urls';

describe('signing in and out', () => {
  const { db, pool } = createDatabase(TEST_OWNER_URL);
  let api: Api;

  beforeEach(async () => {
    await resetTestData();
    api = await startApi();
  });
  afterEach(() => api.stop());
  afterAll(() => pool.end());

  const login = (email: string, password = DEMO_PASSWORD) =>
    api.http().post('/auth/login').send({ email, password });
  const me = (cookie: string) => api.http().get('/auth/me').set('Cookie', cookie);

  it('sets a protected cookie and stores only a hash of its token', async () => {
    const response = await login(' Admin@Demo.example ').expect(204);
    const header = response.get('Set-Cookie')![0]!;
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
      expect(header).toContain(flag);
    }
    const profile = await me(cookieOf(response)).expect(200);
    expect(profile.body).toMatchObject({ email: 'admin@demo.example', role: 'ADMIN' });
    expect(JSON.stringify(profile.body)).not.toContain('argon2');

    const [stored] = await db.select().from(sessions);
    expect(stored!.tokenHash).not.toBe(cookieOf(response).split('=')[1]);
  });

  it('gives the same answer for a wrong password, an unknown email and a disabled user', async () => {
    await db.update(users).set({ active: false }).where(eq(users.email, 'finance@demo.example'));
    const bodies = [
      (await login('admin@demo.example', 'wrong').expect(401)).body,
      (await login('nobody@demo.example').expect(401)).body,
      (await login('finance@demo.example').expect(401)).body,
      // A seeded user with no usable password.
      (await login('buyer2@demo.example', '!').expect(401)).body,
    ] as unknown[];
    for (const body of bodies) expect(body).toEqual(bodies[0]);
  });

  it('blocks simultaneous password guesses once the limit is reached', async () => {
    const guesses = await Promise.all(
      Array.from({ length: MAX_FAILURES + 5 }, () => login('admin@demo.example', 'wrong')),
    );
    const statuses = guesses.map((guess) => guess.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(MAX_FAILURES);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    const blocked = await login('admin@demo.example').expect(429);
    expect(blocked.body).toMatchObject({ code: 'TOO_MANY_ATTEMPTS' });
    await login('operations@demo.example').expect(204);
  });

  it('ends the session on the server at sign-out', async () => {
    const cookie = await api.signIn('FINANCE');
    await me(cookie).expect(200);
    const response = await api.http().post('/auth/logout').set('Cookie', cookie).expect(204);
    expect(response.get('Set-Cookie')![0]).toContain('1970');
    await me(cookie).expect(401);
  });

  it('refuses an expired session', async () => {
    const cookie = await api.signIn('FINANCE');
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1_000) });
    await me(cookie).expect(401);
  });

  it.each(['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] as const)(
    'offers one-click sign-in as %s',
    async (role) => {
      const response = await me(await api.signIn(role)).expect(200);
      expect(response.body).toMatchObject({ role });
    },
  );

  it('has no one-click sign-in outside demo mode', async () => {
    const live = await startApi({ env: { DEMO_MODE: 'false' } });
    await live.http().post('/auth/demo-login').send({ role: 'ADMIN' }).expect(404);
    await live.stop();
  });

  it('rejects malformed input', async () => {
    await login('not-an-email').expect(400);
    await api.http().post('/auth/demo-login').send({ role: 'OWNER' }).expect(400);
    await api
      .http()
      .post('/auth/login')
      .send({ email: { $ne: null }, password: ['x'] })
      .expect(400);
  });
});
