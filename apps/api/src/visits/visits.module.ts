import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { StockModule } from '../stock/stock.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { VisitsController } from './visits.controller';
import { VisitsService } from './visits.service';

@Module({
  imports: [AuditModule, StockModule, WorkflowModule],
  controllers: [VisitsController],
  providers: [VisitsService],
})
export class VisitsModule {}
