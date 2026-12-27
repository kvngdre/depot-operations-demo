# 0002: Drizzle for database access

**Status:** accepted

## Context

The stock rules need row locks (`SELECT ... FOR UPDATE`), and the booking rules need PostgreSQL exclusion constraints. Prisma and TypeORM were the main alternatives.

## Decision

Use Drizzle, with SQL migrations committed to the repository. Migrations generated from the schema are reviewed as SQL. Rules that Drizzle cannot express are written by hand in custom migrations.

## Consequences

- Row locks are part of the typed query builder. In Prisma they need raw SQL.
- Queries read much like the SQL they run, which makes them easier to explain and tune.
- The schema files do not show the exclusion constraints, triggers or permissions. Comments in the schema point to the migration, and integration tests cover them.
- Drizzle is younger than the alternatives and less widely known.
