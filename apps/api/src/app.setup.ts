import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Shared by the server and the integration tests, so both run the same configuration. */
export function configureApp(app: INestApplication): void {
  // Unknown fields are rejected rather than silently ignored.
  app.useGlobalPipes(
    new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
  );
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle('Depot Operations Demo API')
    .setDescription('Portfolio demo. All companies, people, trucks and volumes are fictional.')
    .setVersion('0.1.0')
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}
