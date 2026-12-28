import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { DatabaseModule } from './db/database.module';
import { DemoController } from './demo/demo.controller';
import { HealthController } from './health/health.controller';
import { LiveModule } from './live/live.module';
import { OrdersModule } from './orders/orders.module';
import { ReconciliationModule } from './reconciliation/reconciliation.module';
import { UsersModule } from './users/users.module';
import { VisitsModule } from './visits/visits.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    AuditModule,
    UsersModule,
    CatalogueModule,
    OrdersModule,
    VisitsModule,
    ReconciliationModule,
    LiveModule,
  ],
  controllers: [HealthController, DemoController],
})
export class AppModule {}
