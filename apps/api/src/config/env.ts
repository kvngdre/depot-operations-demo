import { plainToInstance, Type } from 'class-transformer';
import { IsIn, IsInt, IsString, Matches, Max, Min, validateSync } from 'class-validator';

const POSTGRES_URL = /^postgres(ql)?:\/\/.+/;

/** Settings the running API needs. The owner database URL is deliberately not one of them. */
export class ApiEnv {
  @Matches(POSTGRES_URL, { message: 'DATABASE_URL must be a postgres:// URL' })
  DATABASE_URL!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3001;

  /** Turns on one-click sign-in for the demo accounts. */
  @IsIn(['true', 'false'], { message: 'DEMO_MODE must be "true" or "false"' })
  DEMO_MODE: string = 'false';

  /** On unless switched off, so forgetting to set it cannot weaken a deployed system. */
  @IsIn(['true', 'false'], { message: 'COOKIE_SECURE must be "true" or "false"' })
  COOKIE_SECURE: string = 'true';

  /**
   * Whose `X-Forwarded-For` header to believe, as an Express "trust proxy" list of addresses or
   * ranges. Empty trusts nobody, because any caller can send that header.
   */
  @IsString()
  TRUSTED_PROXIES: string = '';
}

/** Settings for the migration command, which creates the restricted role from DATABASE_URL. */
export class MigrationEnv {
  @Matches(POSTGRES_URL, { message: 'DATABASE_URL must be a postgres:// URL' })
  DATABASE_URL!: string;

  @Matches(POSTGRES_URL, { message: 'MIGRATION_DATABASE_URL must be a postgres:// URL' })
  MIGRATION_DATABASE_URL!: string;
}

/** Settings for the demo data command. */
export class SeedEnv {
  @Matches(POSTGRES_URL, { message: 'MIGRATION_DATABASE_URL must be a postgres:// URL' })
  MIGRATION_DATABASE_URL!: string;

  @Matches(/^true$/, { message: 'DEMO_MODE must be "true" to load or reset demo data' })
  DEMO_MODE!: string;

  @IsString()
  @Matches(/^.{8,}$/, { message: 'DEMO_PASSWORD must have at least 8 characters' })
  DEMO_PASSWORD!: string;
}

/** Fails at start-up, naming every bad setting without printing its value. */
export function loadEnv<T extends object>(
  schema: new () => T,
  source: Record<string, string | undefined> = process.env,
): T {
  const env = plainToInstance(schema, source, { exposeDefaultValues: true });
  const errors = validateSync(env);
  if (errors.length > 0) {
    const reasons = errors.flatMap((error) => Object.values(error.constraints ?? {}));
    throw new Error(`Invalid environment:\n- ${reasons.join('\n- ')}`);
  }
  return env;
}
