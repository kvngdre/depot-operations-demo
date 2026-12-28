import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { MovementsController } from './movements.controller';
import { MovementsService } from './movements.service';
import { StockService } from './stock.service';

@Module({
  imports: [AuditModule],
  controllers: [MovementsController],
  providers: [StockService, MovementsService],
  exports: [StockService, MovementsService],
})
export class StockModule {}
