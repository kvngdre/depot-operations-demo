import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { AppModule } from '../src/app.module';
import { createOpenApiDocument } from '../src/app.setup';
import type { Role } from '../src/auth/access.decorators';
import { ApiEnv } from '../src/config/env';
import { type Api, cookieOf, resetTestData, startApi } from './api-harness';
import { TEST_APP_URL } from './database-urls';

const ROLES: Role[] = ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'];

/** Who may call each route. A new route fails the first test below until it is added here. */
const PERMISSIONS: Record<string, 'public' | Role[]> = {
  'GET /health': 'public',
  'GET /demo': 'public',
  'POST /auth/login': 'public',
  'POST /auth/demo-login': 'public',
  'POST /auth/logout': 'public',
  'GET /auth/me': ROLES,
  'GET /users': ['ADMIN'],
  'POST /users': ['ADMIN'],
  'PATCH /users/{id}': ['ADMIN'],
  'GET /audit-log': ['ADMIN'],
  'GET /products': ROLES,
  'POST /products': ['ADMIN'],
  'PATCH /products/{id}': ['ADMIN'],
  'GET /tanks': ['ADMIN', 'OPERATIONS', 'FINANCE'],
  'POST /tanks': ['ADMIN'],
  'PATCH /tanks/{id}': ['ADMIN'],
  'GET /trucks': ['ADMIN', 'OPERATIONS'],
  'POST /trucks': ['ADMIN'],
  'PATCH /trucks/{id}': ['ADMIN'],
  'GET /bays': ['ADMIN', 'OPERATIONS'],
  'GET /orders': ROLES,
  'GET /orders/{id}': ROLES,
  'POST /orders': ['CUSTOMER'],
  'POST /orders/{id}/confirm-payment': ['FINANCE'],
  'POST /orders/{id}/approve': ['OPERATIONS'],
  'POST /orders/{id}/cancel': ['CUSTOMER', 'OPERATIONS'],
  'GET /visits': ['ADMIN', 'OPERATIONS'],
  'POST /visits': ['OPERATIONS'],
  'POST /visits/{id}/arrive': ['OPERATIONS'],
  'POST /visits/{id}/start-loading': ['OPERATIONS'],
  'POST /visits/{id}/record-loading': ['OPERATIONS'],
  'POST /visits/{id}/dispatch': ['OPERATIONS'],
  'POST /visits/{id}/cancel': ['OPERATIONS'],
  'GET /stock/movements': ['ADMIN', 'OPERATIONS', 'FINANCE'],
  'POST /stock/receipts': ['OPERATIONS'],
  'POST /stock/receipts/{id}/correct': ['ADMIN'],
  'POST /stock/adjustments': ['ADMIN'],
  'GET /reconciliations': ['ADMIN', 'OPERATIONS', 'FINANCE'],
  'GET /reconciliations/running-variance': ['ADMIN', 'OPERATIONS', 'FINANCE'],
  'GET /reconciliations/{id}': ['ADMIN', 'OPERATIONS', 'FINANCE'],
  'POST /reconciliations': ['OPERATIONS'],
  'POST /reconciliations/{id}/close': ['ADMIN'],
  'POST /reconciliations/{id}/replace': ['OPERATIONS'],
};
const restricted = Object.entries(PERMISSIONS).filter(([, who]) => who !== 'public');

describe('access control', () => {
  let api: Api;
  const cookies = {} as Record<Role, string>;

  beforeAll(async () => {
    await resetTestData();
    api = await startApi();
    for (const role of ROLES) cookies[role] = await api.signIn(role);
  });
  afterAll(() => api.stop());

  const call = (route: string, cookie?: string) => {
    const [method, path] = route.split(' ') as [string, string];
    const url = path.replace('{id}', '00000000-0000-4000-8000-000000000000');
    const verb = method.toLowerCase() as 'get' | 'post' | 'patch';
    const pending = api.http()[verb](url);
    return cookie ? pending.set('Cookie', cookie) : pending;
  };

  it('lists every route the API has', () => {
    const routes = Object.entries(createOpenApiDocument(api.app).paths).flatMap(([path, item]) =>
      Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(routes.sort()).toEqual(Object.keys(PERMISSIONS).sort());
  });

  it.each(restricted)('%s refuses anyone not signed in', async (route) => {
    await call(route).expect(401);
    await call(route, 'depot_session=made-up').expect(401);
  });

  it.each(restricted)('%s allows exactly the listed roles', async (route, allowed) => {
    for (const role of ROLES) {
      const { status } = await call(route, cookies[role]);
      // An allowed call may still fail validation. What matters is that access was not refused.
      expect([role, status !== 403 && status !== 401]).toEqual([role, allowed.includes(role)]);
    }
  });

  it('refuses a route whose author forgot to say who may use it', async () => {
    @Controller('forgotten')
    class ForgottenController {
      @Get()
      get() {
        return 'secret';
      }
    }
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ForgottenController],
    })
      .overrideProvider(ApiEnv)
      .useValue({ DATABASE_URL: TEST_APP_URL, DEMO_MODE: 'true', COOKIE_SECURE: 'true' })
      .compile();
    const app = module.createNestApplication<INestApplication<Server>>();
    await app.init();
    const server = app.getHttpServer();
    const login = await request(server).post('/auth/demo-login').send({ role: 'ADMIN' });
    await request(server).get('/forgotten').set('Cookie', cookieOf(login)).expect(403);
    await app.close();
  });
});
