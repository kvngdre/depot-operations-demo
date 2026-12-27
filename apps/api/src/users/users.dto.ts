import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { NormaliseEmail } from '../auth/auth.dto';
import { userRole } from '../db/schema';

/** Names are shown to other people, so they are kept short enough not to flood a page. */
export const MAX_NAME_LENGTH = 60;

type Role = (typeof userRole.enumValues)[number];

const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));
/** Unlike `@IsOptional()`, this rejects null, which these columns cannot hold. */
const MayBeOmitted = () => ValidateIf((_, value) => value !== undefined);

export class UserResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: userRole.enumValues, enumName: 'UserRole' })
  role!: Role;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  customerId!: string | null;

  @ApiProperty({ description: 'Shared demo accounts cannot be changed' })
  isDemo!: boolean;

  @ApiProperty()
  active!: boolean;

  @ApiProperty()
  createdAt!: Date;
}

export class CreateUserRequest {
  @ApiProperty()
  @NormaliseEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ maxLength: MAX_NAME_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name!: string;

  @ApiProperty({ minLength: 12 })
  @IsString()
  @MinLength(12)
  @MaxLength(200)
  password!: string;

  @ApiProperty({ enum: userRole.enumValues, enumName: 'UserRole' })
  @IsIn(userRole.enumValues)
  role!: Role;

  @ApiPropertyOptional({ format: 'uuid', description: 'Required for CUSTOMER, otherwise omit' })
  @MayBeOmitted()
  @IsUUID()
  customerId?: string;
}

export class UpdateUserRequest {
  @ApiPropertyOptional({ maxLength: MAX_NAME_LENGTH })
  @MayBeOmitted()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name?: string;

  @ApiPropertyOptional({ enum: userRole.enumValues, enumName: 'UserRole' })
  @MayBeOmitted()
  @IsIn(userRole.enumValues)
  role?: Role;

  @ApiPropertyOptional({ format: 'uuid', description: 'Cleared when the role is not CUSTOMER' })
  @MayBeOmitted()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional()
  @MayBeOmitted()
  @IsBoolean()
  active?: boolean;
}
