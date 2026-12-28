import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_LITRES, Trim } from '../common/validation';
import { reconciliationStatus } from '../db/schema';
import { MAX_REASON, MovementResponse } from '../stock/movements.dto';

type Status = (typeof reconciliationStatus.enumValues)[number];

/** There is no time to enter: a dip is recorded when it is taken, while nothing is moving. */
export class RecordDipRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tankId!: string;

  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(MAX_LITRES)
  measuredLitres!: number;
}

export class ReplaceDipRequest {
  @ApiProperty({ type: 'integer', minimum: 0, description: 'The right reading for the same dip' })
  @IsInt()
  @Min(0)
  @Max(MAX_LITRES)
  measuredLitres!: number;

  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;
}

export class CloseReconciliationRequest {
  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;
}

export class ReconciliationsQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tankId?: string;

  @ApiPropertyOptional({ enum: reconciliationStatus.enumValues, enumName: 'ReconciliationStatus' })
  @IsOptional()
  @IsIn(reconciliationStatus.enumValues)
  status?: Status;

  @ApiPropertyOptional({ format: 'uuid', description: '`nextCursor` from the previous page' })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;
}

export class ReconciliationResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  tankId!: string;

  @ApiProperty()
  tank!: string;

  @ApiProperty({ enum: reconciliationStatus.enumValues, enumName: 'ReconciliationStatus' })
  status!: Status;

  @ApiProperty({ description: 'When the tank was measured' })
  dippedAt!: Date;

  @ApiProperty({ description: 'When the reading was entered' })
  recordedAt!: Date;

  @ApiProperty()
  dippedBy!: string;

  @ApiProperty({ type: 'integer' })
  openingLitres!: number;

  @ApiProperty({ type: 'integer' })
  receiptsLitres!: number;

  @ApiProperty({ type: 'integer' })
  loadingsLitres!: number;

  @ApiProperty({ type: 'integer' })
  adjustmentsLitres!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Opening plus receipts, minus loadings, plus adjustments',
  })
  expectedLitres!: number;

  @ApiProperty({ type: 'integer' })
  measuredLitres!: number;

  @ApiProperty({ type: 'integer', description: 'Measured minus expected' })
  varianceLitres!: number;

  @ApiProperty({ type: 'integer', description: 'The tank’s tolerance when it was dipped' })
  toleranceLitres!: number;

  @ApiProperty({ description: 'The variance is larger than the tolerance' })
  flagged!: boolean;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ type: Date, nullable: true })
  closedAt!: Date | null;

  @ApiProperty({ type: String, nullable: true, description: 'Null if it closed automatically' })
  closedBy!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  replacesId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  replacementReason!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  replacedById!: string | null;
}

export class ReconciliationPage {
  @ApiProperty({ type: [ReconciliationResponse] })
  items!: ReconciliationResponse[];

  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page' })
  nextCursor!: string | null;
}

export class ReconciliationDetail extends ReconciliationResponse {
  @ApiProperty({ type: [MovementResponse], description: 'The movements this period counted' })
  movements!: MovementResponse[];

  @ApiProperty({
    type: [MovementResponse],
    description: 'Entered after the dip that had measured them. They add up to zero.',
  })
  lateEntries!: MovementResponse[];

  @ApiProperty({
    type: [MovementResponse],
    description: 'What closing this period added to the ledger, and any reversal of it',
  })
  corrections!: MovementResponse[];
}

export class RunningVariance {
  @ApiProperty({ format: 'uuid' })
  tankId!: string;

  @ApiProperty()
  tank!: string;

  @ApiProperty({ type: 'integer', description: 'At most 10. Replaced readings are left out.' })
  periods!: number;

  @ApiProperty({ type: 'integer', description: 'How many of those periods were short' })
  shortPeriods!: number;

  @ApiProperty({ type: 'integer', description: 'Total variance over those periods' })
  totalLitres!: number;
}
