import 'reflect-metadata';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadEnv, ScheduleEnv } from '../config/env';
import { createDatabase } from '../db/client';
import { resetDemoData } from '../db/seed/seed';
import { runSchedule } from './reset-schedule';

const env = loadEnv(ScheduleEnv);

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit(0));

void runSchedule({
  everyHours: env.RESET_EVERY_HOURS,
  // Connected only while it works, because it sleeps for hours in between.
  reset: async () => {
    const { db, pool } = createDatabase(env.MIGRATION_DATABASE_URL);
    try {
      await resetDemoData(db, env.DEMO_PASSWORD);
    } finally {
      await pool.end();
    }
  },
  now: () => new Date(),
  sleep,
  log: (message, error) =>
    error === undefined ? console.log(message) : console.error(message, error),
});
