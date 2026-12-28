import { nextReset, runSchedule } from './reset-schedule';

describe('nextReset', () => {
  // 23:00, 05:00, 11:00 and 17:00 UTC are 00:00, 06:00, 12:00 and 18:00 in Lagos.
  it.each([
    ['2026-03-10T12:34:56Z', '2026-03-10T17:00:00Z'],
    ['2026-03-10T16:59:59Z', '2026-03-10T17:00:00Z'],
    ['2026-03-10T17:00:00Z', '2026-03-10T23:00:00Z'],
    ['2026-03-10T22:30:00Z', '2026-03-10T23:00:00Z'],
    ['2026-12-31T23:30:00Z', '2027-01-01T05:00:00Z'],
  ])('after %s is %s', (now, next) => {
    expect(nextReset(new Date(now), 6)).toEqual(new Date(next));
  });
});

describe('runSchedule', () => {
  it('resets on time, and tries again after a failure without missing the next one', async () => {
    let clock = Date.parse('2026-03-10T16:30:00Z');
    const resets: string[] = [];
    let failures = 2;
    await runSchedule({
      everyHours: 6,
      now: () => new Date(clock),
      sleep: (ms) => Promise.resolve((clock += ms)),
      log: () => undefined,
      reset: () => {
        if (failures-- > 0) return Promise.reject(new Error('database is restarting'));
        resets.push(new Date(clock).toISOString());
        return Promise.resolve();
      },
      rounds: 3,
    });
    expect(resets).toEqual([
      '2026-03-10T17:02:00.000Z',
      '2026-03-10T23:00:00.000Z',
      '2026-03-11T05:00:00.000Z',
    ]);
  });
});
