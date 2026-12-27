import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { AppModule } from './app.module';
import { createOpenApiDocument } from './app.setup';

/** Writes the API description that the web app's types are generated from. Needs no database. */
async function main(): Promise<void> {
  process.env.DATABASE_URL ??= 'postgres://unused@localhost/unused';
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  writeFileSync('openapi.json', `${JSON.stringify(createOpenApiDocument(app), null, 2)}\n`);
  await app.close();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
