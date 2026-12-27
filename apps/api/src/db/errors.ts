import { DatabaseError } from 'pg';

/** Drizzle wraps driver errors, so the Postgres one has to be found in the cause chain. */
export function findDatabaseError(error: unknown): DatabaseError | undefined {
  let current = error;
  while (current instanceof Error) {
    if (current instanceof DatabaseError) return current;
    current = current.cause;
  }
  return undefined;
}
