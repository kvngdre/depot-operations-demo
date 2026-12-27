import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';

export const MAX_FAILURES = 10;
export const WINDOW_MS = 15 * 60_000;
const MAX_TRACKED = 10_000;

/**
 * Slows password guessing by limiting failures per email address. Counts are kept in memory, which
 * is enough for one API process. Several processes would need a shared store.
 */
@Injectable()
export class LoginLimiter {
  private readonly attempts = new Map<string, { count: number; resetsAt: number }>();

  /**
   * Counts an attempt before the password is checked, so a burst of simultaneous guesses cannot
   * all pass before the first failure is recorded.
   */
  begin(email: string, now = Date.now()): void {
    const current = this.attempts.get(email);
    const entry = current && current.resetsAt > now ? current : this.open(email, now);
    if (entry.count >= MAX_FAILURES) {
      throw new ApiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'TOO_MANY_ATTEMPTS',
        'Too many failed sign-ins for this email. Try again in 15 minutes.',
      );
    }
    entry.count++;
  }

  succeeded(email: string): void {
    this.attempts.delete(email);
  }

  private open(email: string, now: number) {
    // Oldest first, so memory stays bounded even if someone tries endless addresses.
    if (this.attempts.size >= MAX_TRACKED) {
      this.attempts.delete(this.attempts.keys().next().value!);
    }
    const entry = { count: 0, resetsAt: now + WINDOW_MS };
    this.attempts.delete(email);
    this.attempts.set(email, entry);
    return entry;
  }
}
