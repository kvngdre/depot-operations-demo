import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { tanks } from './catalogue';
import { id, instant } from './columns';
import { truckVisits } from './orders';
import { users } from './people';

export const movementType = pgEnum('movement_type', [
  'OPENING',
  'RECEIPT',
  'LOADING',
  'ADJUSTMENT',
  'RECONCILIATION',
]);

export const reconciliationStatus = pgEnum('reconciliation_status', ['OPEN', 'CLOSED']);

/**
 * One dip and the period it closes, which covers the movements after `afterMovementId` up to and
 * including `throughMovementId`. The figures are a snapshot, so a later change cannot alter them.
 */
export const reconciliations = pgTable(
  'reconciliations',
  {
    id: id(),
    tankId: uuid()
      .notNull()
      .references(() => tanks.id),
    // Not foreign keys: movements also point here, and ledger rows can never be deleted anyway.
    afterMovementId: bigint({ mode: 'number' }).notNull(),
    throughMovementId: bigint({ mode: 'number' }).notNull(),
    dippedAt: instant().notNull().defaultNow(),
    dippedBy: uuid()
      .notNull()
      .references(() => users.id),
    openingLitres: integer().notNull(),
    receiptsLitres: integer().notNull(),
    loadingsLitres: integer().notNull(),
    adjustmentsLitres: integer().notNull(),
    expectedLitres: integer().notNull(),
    measuredLitres: integer().notNull(),
    varianceLitres: integer().notNull(),
    /** The tank's tolerance at the time, so changing the setting does not rewrite history. */
    toleranceLitres: integer().notNull(),
    flagged: boolean()
      .notNull()
      .generatedAlwaysAs(sql`abs(variance_litres) > tolerance_litres`),
    status: reconciliationStatus().notNull(),
    reason: text(),
    closedAt: instant(),
    closedBy: uuid().references(() => users.id),
  },
  (t) => [
    check(
      'reconciliations_expected_formula',
      sql`${t.expectedLitres} = ${t.openingLitres} + ${t.receiptsLitres} - ${t.loadingsLitres} + ${t.adjustmentsLitres}`,
    ),
    check(
      'reconciliations_variance_formula',
      sql`${t.varianceLitres} = ${t.measuredLitres} - ${t.expectedLitres}`,
    ),
    check(
      'reconciliations_not_negative',
      sql`${t.measuredLitres} >= 0 and ${t.receiptsLitres} >= 0 and ${t.loadingsLitres} >= 0 and ${t.toleranceLitres} >= 0`,
    ),
    check('reconciliations_period_order', sql`${t.throughMovementId} >= ${t.afterMovementId}`),
    check(
      'reconciliations_closed_has_time',
      sql`(${t.status} = 'CLOSED') = (${t.closedAt} is not null)`,
    ),
    check(
      'reconciliations_flagged_needs_reason',
      sql`${t.status} = 'OPEN' or abs(${t.varianceLitres}) <= ${t.toleranceLitres} or (length(trim(coalesce(${t.reason}, ''))) > 0 and ${t.closedBy} is not null)`,
    ),
    index('reconciliations_tank_idx').on(t.tankId, t.dippedAt),
  ],
);

/** Append-only ledger. `litres` is signed: positive adds stock, negative removes it. */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    tankId: uuid()
      .notNull()
      .references(() => tanks.id),
    type: movementType().notNull(),
    litres: integer().notNull(),
    visitId: uuid().references(() => truckVisits.id),
    reconciliationId: uuid().references(() => reconciliations.id),
    /** Delivery note or similar. */
    reference: text(),
    reason: text(),
    recordedBy: uuid()
      .notNull()
      .references(() => users.id),
    occurredAt: instant().notNull().defaultNow(),
  },
  (t) => [
    check(
      'stock_movements_sign',
      sql`case ${t.type} when 'LOADING' then ${t.litres} < 0 when 'OPENING' then ${t.litres} >= 0 when 'RECEIPT' then ${t.litres} > 0 else ${t.litres} <> 0 end`,
    ),
    check(
      'stock_movements_source',
      sql`(${t.type} = 'LOADING') = (${t.visitId} is not null) and (${t.type} = 'RECONCILIATION') = (${t.reconciliationId} is not null)`,
    ),
    check(
      'stock_movements_adjustment_reason',
      sql`${t.type} <> 'ADJUSTMENT' or length(trim(coalesce(${t.reason}, ''))) > 0`,
    ),
    uniqueIndex('stock_movements_one_loading_per_visit').on(t.visitId),
    uniqueIndex('stock_movements_one_correction_per_reconciliation').on(t.reconciliationId),
    uniqueIndex('stock_movements_one_opening_per_tank')
      .on(t.tankId)
      .where(sql`${t.type} = 'OPENING'`),
    index('stock_movements_tank_idx').on(t.tankId, t.id),
  ],
);
