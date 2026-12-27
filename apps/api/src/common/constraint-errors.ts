import { findDatabaseError } from '../db/errors';
import { RuleViolation } from './api-error';

/**
 * Turns a broken database constraint into a clear 409. The database has the final say on these
 * rules, so simultaneous requests cannot break them.
 */
export async function explainConstraints<T>(
  reasons: Record<string, [code: string, message: string]>,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const reason = reasons[findDatabaseError(error)?.constraint ?? ''];
    if (reason) throw new RuleViolation(...reason);
    throw error;
  }
}
