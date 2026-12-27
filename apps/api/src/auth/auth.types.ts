import { ApiProperty } from '@nestjs/swagger';
import type { Request } from 'express';
import { userRole } from '../db/schema';

export class CurrentUserData {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: userRole.enumValues, enumName: 'UserRole' })
  role!: (typeof userRole.enumValues)[number];

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  customerId!: string | null;
}

export type AuthenticatedRequest = Request & { user?: CurrentUserData };
