import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { StockService } from './stock.service';

@Module({ imports: [AuditModule], providers: [StockService], exports: [StockService] })
export class StockModule {}
