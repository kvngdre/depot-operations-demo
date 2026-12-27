import { HttpStatus, Injectable } from '@nestjs/common';
import { isIPv6 } from 'node:net';
import { ApiError } from '../common/api-error';

export const MAX_PER_EMAIL = 10;
export const MAX_PER_ADDRESS = 30;
export const WINDOW_MS = 15 * 60_000;
const MAX_TRACKED = 10_000;

/** Allows `max` attempts per key in each window. */
class AttemptCounter {
  private readonly attempts = new Map<string, { count: number; resetsAt: number }>();

  constructor(private readonly max: number) {}

  /** Counts an attempt, or returns false if the key has none left. */
  take(key: string, now: number): boolean {
    const current = this.attempts.get(key);
    const entry = current && current.resetsAt > now ? current : this.open(key, now);
    if (entry.count >= this.max) return false;
    entry.count++;
    return true;
  }

  clear(key: string): void {
    this.attempts.delete(key);
  }

  private open(key: string, now: number) {
    this.attempts.delete(key);
    // Drops the oldest, so memory stays bounded even if someone tries endless keys.
    if (this.attempts.size >= MAX_TRACKED) {
      this.attempts.delete(this.attempts.keys().next().value!);
    }
    const entry = { count: 0, resetsAt: now + WINDOW_MS };
    this.attempts.set(key, entry);
    return entry;
  }
}

/**
 * Slows password guessing. The email limit protects one account from many visitors, and the address
 * limit stops one visitor trying many accounts or opening endless demo sessions.
 *
 * Attempts are counted before the password is checked, so a burst of simultaneous guesses cannot
 * all pass before the first failure is recorded. Counts are kept in memory, which is enough for one
 * API process. Several processes would need a shared store.
 */
@Injectable()
export class LoginLimiter {
  private readonly emails = new AttemptCounter(MAX_PER_EMAIL);
  private readonly addresses = new AttemptCounter(MAX_PER_ADDRESS);

  /** Counts every kind of sign-in, successful or not. */
  countAddress(address: string | undefined, now = Date.now()): void {
    if (!this.addresses.take(networkOf(address), now)) throw tooManyAttempts();
  }

  countEmail(email: string, now = Date.now()): void {
    if (!this.emails.take(email, now)) throw tooManyAttempts();
  }

  /** The address count is kept, or an attacker could clear it by signing in to their own account. */
  succeeded(email: string): void {
    this.emails.clear(email);
  }
}

const tooManyAttempts = () =>
  new ApiError(
    HttpStatus.TOO_MANY_REQUESTS,
    'TOO_MANY_ATTEMPTS',
    'Too many sign-in attempts. Try again in 15 minutes.',
  );

/** One IPv6 customer usually controls a whole /64 network, so its addresses share one count. */
export function networkOf(address: string | undefined): string {
  if (!address) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  if (!isIPv6(address)) return address;

  const [head = '', tail] = address.split('%')[0]!.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(Math.max(zeros, 0)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}
