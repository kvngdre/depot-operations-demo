import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, MaxLength } from 'class-validator';
import { userRole } from '../db/schema';

/** Emails are stored in lower case, so they are compared that way too. */
export const NormaliseEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

export class LoginRequest {
  @ApiProperty({ example: 'operations@demo.example' })
  @NormaliseEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  // Capped because hashing time grows with length.
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  password!: string;
}

export class DemoLoginRequest {
  @ApiProperty({ enum: userRole.enumValues, enumName: 'UserRole' })
  @IsIn(userRole.enumValues)
  role!: (typeof userRole.enumValues)[number];
}
