import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DB } from '../src/db/database.module';
import { TEST_APP_URL } from './database-urls';

describe('GET /health', () => {
  let app: NestExpressApplication<Server> | undefined;

  beforeAll(() => {
    process.env.DATABASE_URL = TEST_APP_URL;
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('reports a reachable database and publishes OpenAPI docs', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestExpressApplication<Server>>();
    configureApp(app);
    await app.init();

    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok', database: 'up' });
    const docs = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(docs.body).toHaveProperty(['paths', '/health', 'get']);
  });

  it('sends security headers on data, errors and docs, and hides the framework', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestExpressApplication<Server>>();
    configureApp(app);
    await app.init();

    for (const path of ['/health', '/users', '/no-such-page', '/docs']) {
      const { headers } = await request(app.getHttpServer()).get(path);
      expect(headers).toMatchObject({
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'referrer-policy': 'no-referrer',
        'cache-control': 'no-store',
      });
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(headers).not.toHaveProperty('x-powered-by');
    }
  });

  it('returns 503 without internal details when the database is down', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DB)
      .useValue({ execute: () => Promise.reject(new Error('secret connection detail')) })
      .compile();
    app = module.createNestApplication<NestExpressApplication<Server>>({ logger: false });
    await app.init();

    const response = await request(app.getHttpServer()).get('/health').expect(503);
    expect(response.text).not.toContain('secret');
  });
});
