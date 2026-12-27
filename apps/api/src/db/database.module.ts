import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'pg';
import { ApiEnv, loadEnv } from '../config/env';
import { createDatabase } from './client';

export const DB = Symbol('DB');
const CONNECTION = Symbol('CONNECTION');

type Connection = ReturnType<typeof createDatabase>;

@Global()
@Module({
  providers: [
    { provide: ApiEnv, useFactory: () => loadEnv(ApiEnv) },
    {
      provide: CONNECTION,
      inject: [ApiEnv],
      useFactory: (env: ApiEnv) => createDatabase(env.DATABASE_URL),
    },
    { provide: DB, inject: [CONNECTION], useFactory: (connection: Connection) => connection.db },
  ],
  exports: [DB, ApiEnv],
})
export class DatabaseModule implements OnApplicationShutdown {
  private readonly pool: Pool;

  constructor(@Inject(CONNECTION) connection: Connection) {
    this.pool = connection.pool;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
