import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { ApiEnv, loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadEnv(ApiEnv);
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(env.PORT);
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
