import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import { IsInstant, MAX_LITRES, Trim } from '../common/validation';
import { movementType } from '../db/schema';

export const MAX_REASON = 500;

export class RecordReceiptRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tankId!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  litres!: number;

  @ApiProperty({ example: 'GRN-1042', maxLength: 60, description: 'Delivery note number' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  reference!: string;

  @IsInstant('When the fuel was delivered. Not in the future.')
  occurredAt!: string;
}

export class CorrectReceiptRequest {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'The right volume, or 0 if there was no such delivery',
  })
  @IsInt()
  @Min(0)
  @Max(MAX_LITRES)
  litres!: number;

  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;
}

export class RecordAdjustmentRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tankId!: string;

  @ApiProperty({ type: 'integer', description: 'Negative removes stock. Not zero.' })
  @IsInt()
  @NotEquals(0)
  @Min(-MAX_LITRES)
  @Max(MAX_LITRES)
  litres!: number;

  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;

  @IsInstant('When it happened. After the latest dip, and not in the future.')
  occurredAt!: string;
}

export class MovementsQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tankId?: string;

  @ApiPropertyOptional({ description: '`nextCursor` from the previous page' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cursor?: number;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;
}

export class MovementResponse {
  @ApiProperty({ type: 'integer' })
  id!: number;

  @ApiProperty({ format: 'uuid' })
  tankId!: string;

  @ApiProperty()
  tank!: string;

  @ApiProperty({ enum: movementType.enumValues, enumName: 'MovementType' })
  type!: (typeof movementType.enumValues)[number];

  @ApiProperty({ type: 'integer', description: 'Positive adds stock, negative removes it' })
  litres!: number;

  @ApiProperty({ description: 'When it happened' })
  occurredAt!: Date;

  @ApiProperty({ description: 'When it was entered' })
  enteredAt!: Date;

  @ApiProperty()
  recordedBy!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Delivery note number' })
  reference!: string | null;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'For a loading, its order' })
  orderReference!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'The movement this one reverses, offsets or corrects',
  })
  relatesToId!: number | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The dip that had measured this before it was entered. No period counts it.',
  })
  countedByDipId!: string | null;
}

export class ListedMovement extends MovementResponse {
  @ApiProperty({ description: 'A later entry cancels this one' })
  reversed!: boolean;
}

export class MovementPage {
  @ApiProperty({ type: [ListedMovement] })
  items!: ListedMovement[];

  @ApiProperty({ type: Number, nullable: true, description: 'Null on the last page' })
  nextCursor!: number | null;
}
