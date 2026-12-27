import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsInt, IsISO8601, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { MAX_LITRES } from '../common/validation';
import { visitStatus } from '../db/schema';
import type { VisitStatus } from '../workflow/transitions';

export class ScheduleVisitRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  truckId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  bayId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tankId!: string;

  /** A zone is required, or the server would have to guess which one was meant. */
  @ApiProperty({ example: '2026-03-10T09:00:00+01:00', description: 'Start of a one-hour slot' })
  @IsISO8601({ strict: true, strictSeparator: true })
  slotStart!: string;
}

export class RecordLoadingRequest {
  @ApiProperty({ type: 'integer', description: 'Must equal the ordered volume' })
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  loadedLitres!: number;
}

export class VisitsQuery {
  @ApiPropertyOptional({ description: 'Slots that end after this time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({ description: 'Slots that start before this time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class VisitResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: visitStatus.enumValues, enumName: 'VisitStatus' })
  status!: VisitStatus;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty()
  orderReference!: string;

  @ApiProperty()
  customer!: string;

  @ApiProperty()
  product!: string;

  @ApiProperty({ type: 'integer' })
  volumeLitres!: number;

  @ApiProperty()
  truck!: string;

  @ApiProperty({ format: 'uuid' })
  bayId!: string;

  @ApiProperty()
  bay!: string;

  @ApiProperty()
  tank!: string;

  @ApiProperty()
  slotStart!: Date;

  @ApiProperty()
  slotEnd!: Date;

  @ApiProperty({ type: 'integer', nullable: true })
  loadedLitres!: number | null;
}
