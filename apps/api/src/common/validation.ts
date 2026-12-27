import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';

export const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Unlike `@IsOptional()`, this rejects null, which these columns cannot hold. */
export const MayBeOmitted = () => ValidateIf((_, value) => value !== undefined);

/** Far above any real tank, and safely inside a Postgres integer. */
export const MAX_LITRES = 100_000_000;
