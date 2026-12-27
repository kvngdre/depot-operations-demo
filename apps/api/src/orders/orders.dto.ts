import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { MAX_LITRES, MayBeOmitted } from '../common/validation';
import { orderEventType, orderStatus, visitStatus } from '../db/schema';
import type { OrderStatus, VisitStatus } from '../workflow/transitions';

/** The customer is not accepted here: it always comes from the session. */
export class PlaceOrderRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiProperty({ type: 'integer', minimum: 1, description: 'Whole litres' })
  @IsInt()
  @Min(1)
  @Max(MAX_LITRES)
  volumeLitres!: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Chosen by the caller. Sending the same one again returns the first order.',
  })
  @MayBeOmitted()
  @IsUUID()
  requestId?: string;
}

export class OrdersQuery {
  @ApiPropertyOptional({ enum: orderStatus.enumValues, enumName: 'OrderStatus' })
  @IsOptional()
  @IsIn(orderStatus.enumValues)
  status?: OrderStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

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

export class OrderCustomer {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class OrderProduct {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class OrderSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ORD-10001' })
  reference!: string;

  @ApiProperty({ type: OrderCustomer })
  customer!: OrderCustomer;

  @ApiProperty({ type: OrderProduct })
  product!: OrderProduct;

  @ApiProperty({ type: 'integer' })
  volumeLitres!: number;

  @ApiProperty({ enum: orderStatus.enumValues, enumName: 'OrderStatus' })
  status!: OrderStatus;

  @ApiProperty()
  createdAt!: Date;
}

export class OrderPage {
  @ApiProperty({ type: [OrderSummary] })
  items!: OrderSummary[];

  @ApiProperty({ type: Number, nullable: true, description: 'Null on the last page' })
  nextCursor!: number | null;
}

export class OrderVisit {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: visitStatus.enumValues, enumName: 'VisitStatus' })
  status!: VisitStatus;

  @ApiProperty()
  truck!: string;

  @ApiProperty()
  bay!: string;

  @ApiProperty()
  slotStart!: Date;

  @ApiProperty()
  slotEnd!: Date;

  @ApiProperty({ type: 'integer', nullable: true })
  loadedLitres!: number | null;
}

export class OrderTimelineEvent {
  @ApiProperty({ enum: orderEventType.enumValues, enumName: 'OrderEventType' })
  type!: (typeof orderEventType.enumValues)[number];

  @ApiProperty()
  occurredAt!: Date;
}

/** Customers see this too, so it never names staff. */
export class OrderDetail extends OrderSummary {
  @ApiProperty({ type: OrderVisit, nullable: true })
  visit!: OrderVisit | null;

  @ApiProperty({ type: [OrderTimelineEvent], description: 'Oldest first' })
  timeline!: OrderTimelineEvent[];
}
