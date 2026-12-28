import { Transform } from 'class-transformer';
import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, Matches, ValidateIf } from 'class-validator';

export const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Unlike `@IsOptional()`, this rejects null, which these columns cannot hold. */
export const MayBeOmitted = () => ValidateIf((_, value) => value !== undefined);

/** Far above any real tank, and safely inside a Postgres integer. */
export const MAX_LITRES = 100_000_000;

/** A date and time. It must carry a zone, or the server would have to guess which one was meant. */
export const IsInstant = (description: string) =>
  applyDecorators(
    ApiProperty({ example: '2026-03-10T09:00:00+01:00', description }),
    IsISO8601({ strict: true, strictSeparator: true }),
    Matches(/(Z|[+-]\d{2}:?\d{2})$/i, { message: '$property must include a time zone' }),
  );
