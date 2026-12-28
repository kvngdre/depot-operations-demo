import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LiveService } from './live.service';

@Module({ imports: [AuthModule], providers: [LiveService] })
export class LiveModule {}
