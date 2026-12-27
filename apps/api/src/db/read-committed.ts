import type { Database, Transaction } from './client';

declare const isolation: unique symbol;
/** A transaction known to be READ COMMITTED. Only `readCommitted` creates one. */
export type ReadCommittedTransaction = Transaction & { readonly [isolation]: 'read committed' };

/**
 * Stock checks lock a tank and then read its total in a second statement. That is only correct if
 * the second statement sees what was committed while waiting for the lock, so the isolation level is
 * set here and not left to the server's default. See docs/adr/0006.
 */
export function readCommitted<T>(
  db: Database,
  work: (tx: ReadCommittedTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction((tx) => work(tx as ReadCommittedTransaction), {
    isolationLevel: 'read committed',
  });
}
