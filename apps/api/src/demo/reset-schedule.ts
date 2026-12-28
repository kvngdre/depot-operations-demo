const HOUR = 3_600_000;
/** Africa/Lagos is UTC+1 all year. */
const LAGOS_OFFSET = HOUR;
const MINUTE = 60_000;
const TRIES = 5;

/**
 * Counted from midnight in Lagos, so every six hours means 00:00, 06:00, 12:00 and 18:00 there.
 * The reset process and the API both use this, so the time shown is the time it happens.
 */
export function nextReset(now: Date, everyHours: number): Date {
  const step = everyHours * HOUR;
  return new Date((Math.floor((now.getTime() + LAGOS_OFFSET) / step) + 1) * step - LAGOS_OFFSET);
}

interface Schedule {
  everyHours: number;
  reset: () => Promise<void>;
  now: () => Date;
  sleep: (ms: number) => Promise<unknown>;
  log: (message: string, error?: unknown) => void;
  /** Only for tests. The real process never stops. */
  rounds?: number;
}

export async function runSchedule(schedule: Schedule): Promise<void> {
  const { everyHours, now, sleep, log, rounds = Infinity } = schedule;
  for (let round = 0; round < rounds; round++) {
    const at = nextReset(now(), everyHours);
    log(`Next reset: ${at.toISOString()}`);
    // Short steps, so a corrected clock or a paused server cannot make it late.
    for (let left = at.getTime() - now().getTime(); left > 0; left = at.getTime() - now().getTime())
      await sleep(Math.min(left, MINUTE));
    await resetWithRetries(schedule);
  }
}

/** A failed reset leaves the old data in place, and must not stop the ones after it. */
async function resetWithRetries({ reset, sleep, log }: Schedule): Promise<void> {
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      await reset();
      return log('Demo data reset.');
    } catch (error) {
      log(`Reset failed (try ${attempt} of ${TRIES}).`, error);
      if (attempt < TRIES) await sleep(MINUTE);
    }
  }
}
