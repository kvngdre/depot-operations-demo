import { sql } from 'drizzle-orm';
import { boolean, check, index, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, instant, updatedAt } from './columns';

export const userRole = pgEnum('user_role', ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER']);

/** A customer is a company. Its users share its orders. */
export const customers = pgTable('customers', {
  id: id(),
  name: text().notNull().unique(),
  createdAt: createdAt(),
});

export const users = pgTable(
  'users',
  {
    id: id(),
    email: text().notNull().unique(),
    name: text().notNull(),
    passwordHash: text().notNull(),
    role: userRole().notNull(),
    customerId: uuid().references(() => customers.id),
    /** Shared public login. The API refuses to change or disable these accounts. */
    isDemo: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check(
      'users_customer_only_for_customer_role',
      sql`(${t.role} = 'CUSTOMER') = (${t.customerId} is not null)`,
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    /** Only a hash is stored, so a leaked table cannot be used to sign in. */
    tokenHash: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    expiresAt: instant().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);
