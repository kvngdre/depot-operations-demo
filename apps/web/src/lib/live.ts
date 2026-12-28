export type Change = 'orders' | 'stock' | 'everything';

/** The API closes a connection with this code when the session behind it has ended. */
export const SIGNED_OUT = 4401;

/** Whether a page shows anything that this change could affect. */
export function concerns(path: string, change: Change): boolean {
  if (change === 'everything') return true;
  // Entries that move while someone reads them would be a nuisance.
  if (path === '/audit') return false;
  if (path === '/schedule') return change === 'orders';
  if (path.startsWith('/reconciliation')) return change === 'stock';
  // The rest show both: trucks that are loading hold stock, and orders list the tanks to load from.
  return true;
}

/** Waits longer after each failure, up to 30 seconds. `random` keeps pages from returning at once. */
export function retryDelay(failures: number, random = Math.random()): number {
  const longest = Math.min(30_000, 1_000 * 2 ** failures);
  return longest * (0.5 + random / 2);
}
