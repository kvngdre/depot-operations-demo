import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { Role } from '../src/auth/access.decorators';
import { ApiEnv } from '../src/config/env';
import { createDatabase } from '../src/db/client';
import { resetDemoData } from '../src/db/seed/seed';
import { TEST_APP_URL, TEST_OWNER_URL } from './database-urls';

export const DEMO_PASSWORD = 'demo-password';

interface Options {
  env?: Partial<ApiEnv>;
  customise?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/** Starts the real application against the test database, as the restricted role. */
export async function startApi({ env, customise = (builder) => builder }: Options = {}) {
  const settings: ApiEnv = {
    DATABASE_URL: TEST_APP_URL,
    PORT: 0,
    DEMO_MODE: 'true',
    COOKIE_SECURE: 'true',
    TRUSTED_PROXIES: '',
    WEB_ORIGIN: 'http://localhost:3000',
    ...env,
  };
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ApiEnv)
    .useValue(settings);
  const module = await customise(builder).compile();
  const app = module.createNestApplication<NestExpressApplication<Server>>({ logger: false });
  configureApp(app);
  await app.init();
  const http = () => request(app.getHttpServer());

  return {
    app,
    http,
    /** Returns the cookie header of a new session. */
    signIn: async (role: Role): Promise<string> =>
      cookieOf(await http().post('/auth/demo-login').send({ role }).expect(204)),
    stop: () => app.close(),
  };
}
export type Api = Awaited<ReturnType<typeof startApi>>;

export function cookieOf(response: request.Response): string {
  const header = response.get('Set-Cookie')?.[0];
  if (!header) throw new Error('The response set no cookie');
  return header.split(';')[0]!;
}

export async function resetTestData(): Promise<void> {
  const { db, pool } = createDatabase(TEST_OWNER_URL);
  try {
    await resetDemoData(db, DEMO_PASSWORD);
  } finally {
    await pool.end();
  }
}
