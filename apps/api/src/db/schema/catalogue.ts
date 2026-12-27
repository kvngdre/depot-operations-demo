import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns';

export const products = pgTable('products', {
  id: id(),
  code: text().notNull().unique(),
  name: text().notNull(),
  active: boolean().notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** There is no stored balance here. Book stock is the sum of the tank's stock movements. */
export const tanks = pgTable(
  'tanks',
  {
    id: id(),
    code: text().notNull().unique(),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    capacityLitres: integer().notNull(),
    toleranceLitres: integer().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('tanks_capacity_positive', sql`${t.capacityLitres} > 0`),
    check('tanks_tolerance_not_negative', sql`${t.toleranceLitres} >= 0`),
  ],
);

export const bays = pgTable('bays', {
  id: id(),
  code: text().notNull().unique(),
  active: boolean().notNull().default(true),
  createdAt: createdAt(),
});

export const trucks = pgTable(
  'trucks',
  {
    id: id(),
    registration: text().notNull().unique(),
    haulier: text().notNull(),
    capacityLitres: integer().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('trucks_capacity_positive', sql`${t.capacityLitres} > 0`)],
);
