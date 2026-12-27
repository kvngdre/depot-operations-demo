import 'reflect-metadata';
import { ApiEnv, loadEnv, SeedEnv } from './env';

describe('loadEnv', () => {
  it('converts the port and applies its default', () => {
    const DATABASE_URL = 'postgres://user:pass@localhost/db';
    expect(loadEnv(ApiEnv, { DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
    expect(loadEnv(ApiEnv, { DATABASE_URL }).PORT).toBe(3001);
  });

  it('names the bad setting without leaking its value', () => {
    const load = () => loadEnv(ApiEnv, { DATABASE_URL: 'mysql://user:hunter2@localhost/db' });
    expect(load).toThrow('DATABASE_URL must be a postgres:// URL');
    expect(load).not.toThrow('hunter2');
  });

  it.each([undefined, 'false', '1'])('refuses demo data when DEMO_MODE is %s', (DEMO_MODE) => {
    const source = {
      MIGRATION_DATABASE_URL: 'postgres://user:pass@localhost/db',
      DEMO_PASSWORD: 'long-enough',
      DEMO_MODE,
    };
    expect(() => loadEnv(SeedEnv, source)).toThrow('DEMO_MODE must be "true"');
  });
});
