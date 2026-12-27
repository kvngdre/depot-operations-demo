import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { DatabaseModule } from './db/database.module';
import { HealthController } from './health/health.controller';
import { UsersModule } from './users/users.module';

@Module({
  imports: [DatabaseModule, AuthModule, AuditModule, UsersModule, CatalogueModule],
  controllers: [HealthController],
})
export class AppModule {}
