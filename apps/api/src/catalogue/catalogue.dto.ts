import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_LITRES, MayBeOmitted, Trim } from '../common/validation';

const Code = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  );
const CODE = /^[A-Z0-9][A-Z0-9 -]{0,19}$/;

export class ProductResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  active!: boolean;
}

export class CreateProductRequest {
  @ApiProperty({ example: 'LPG' })
  @Code()
  @Matches(CODE)
  code!: string;

  @ApiProperty({ maxLength: 60 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;
}

export class UpdateProductRequest {
  @ApiPropertyOptional({ maxLength: 60 })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional()
  @MayBeOmitted()
  @IsBoolean()
  active?: boolean;
}

export class TankResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty({ description: 'Product code' })
  product!: string;

  @ApiProperty({ type: 'integer' })
  capacityLitres!: number;

  @ApiProperty({ type: 'integer', description: 'A larger variance is flagged for review' })
  toleranceLitres!: number;

  @ApiProperty()
  active!: boolean;

  @ApiProperty({ type: 'integer', description: 'Sum of all stock movements' })
  bookLitres!: number;

  @ApiProperty({ type: 'integer', description: 'Held for trucks that are loading now' })
  reservedLitres!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Missing according to dips that are waiting for approval',
  })
  shortageLitres!: number;

  @ApiProperty({ type: 'integer', description: 'Book stock minus reserved and missing stock' })
  availableLitres!: number;
}

export class CreateTankRequest {
  @ApiProperty({ example: 'TK-05' })
  @Code()
  @Matches(CODE)
  code!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  capacityLitres!: number;

  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(MAX_LITRES)
  toleranceLitres!: number;
}

/** A tank's product cannot change, because its past movements belong to that product. */
export class UpdateTankRequest {
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @MayBeOmitted()
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  capacityLitres?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @MayBeOmitted()
  @IsInt()
  @Min(0)
  @Max(MAX_LITRES)
  toleranceLitres?: number;

  @ApiPropertyOptional()
  @MayBeOmitted()
  @IsBoolean()
  active?: boolean;
}

export class TruckResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  registration!: string;

  @ApiProperty()
  haulier!: string;

  @ApiProperty({ type: 'integer' })
  capacityLitres!: number;

  @ApiProperty()
  active!: boolean;
}

export class CreateTruckRequest {
  @ApiProperty({ example: 'DEMO-111' })
  @Code()
  @Matches(CODE)
  registration!: string;

  @ApiProperty({ maxLength: 60 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  haulier!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  capacityLitres!: number;
}

export class UpdateTruckRequest {
  @ApiPropertyOptional({ maxLength: 60 })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  haulier?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @MayBeOmitted()
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  capacityLitres?: number;

  @ApiPropertyOptional()
  @MayBeOmitted()
  @IsBoolean()
  active?: boolean;
}

export class BayResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  active!: boolean;
}
