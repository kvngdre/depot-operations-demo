# Depot Operations Demo

A working demo of petroleum depot operations: truck scheduling, loading, stock reconciliation, role-based access and an audit log.

**All companies, people, trucks and volumes are fictional.**

> **Status:** sign-in, roles, the audit log, orders, the truck schedule and loading work. So do the dashboard, stock records and reconciliation. Live updates come next.

## Run it

You need Docker.

```bash
docker compose up
```

| Address                      | What it is        |
| ---------------------------- | ----------------- |
| http://localhost:3000        | Web app           |
| http://localhost:3001/docs   | API documentation |
| http://localhost:3001/health | Health check      |

Open the web app and choose a demo account: Admin, Operations, Finance or Customer.

No `.env` file is needed. The passwords in `docker-compose.yml` are for local use only.

## Develop

You need Node 24.9 or later, pnpm 10 and Docker.

```bash
pnpm install
cp .env.example .env
docker compose up -d db
pnpm db:migrate
pnpm demo:reset
```

Then start each app in its own terminal:

```bash
pnpm --filter api dev
```

```bash
pnpm --filter web dev
```

| Command                         | What it does                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                     | Runs unit and integration tests. Needs the `db` service, and uses a separate `depot_test` database.                                                 |
| `pnpm e2e`                      | Runs the browser tests against a system started with `docker compose up`. The first time, run `pnpm --filter e2e exec playwright install chromium`. |
| `pnpm lint`, `pnpm typecheck`   | Static checks                                                                                                                                       |
| `pnpm demo:reset`               | Deletes everything and reloads the demo data. Refuses to run unless `DEMO_MODE=true`.                                                               |
| `pnpm --filter api db:generate` | Creates a migration after a schema change                                                                                                           |

## Structure

| Path              | Contents                             |
| ----------------- | ------------------------------------ |
| `apps/api`        | NestJS API                           |
| `apps/api/src/db` | Schema, migrations and demo data     |
| `apps/web`        | Next.js web app                      |
| `e2e`             | Browser end-to-end tests             |
| `deploy`          | What the server runs                 |
| `docs/adr`        | Records of the main design decisions |

## Design decisions

- [0001: Modular monolith](docs/adr/0001-modular-monolith.md)
- [0002: Drizzle for database access](docs/adr/0002-drizzle.md)
- [0003: Append-only stock ledger](docs/adr/0003-append-only-ledger.md)
- [0004: Rules enforced by the database](docs/adr/0004-database-enforced-rules.md)
- [0005: Server-side sessions and role checks](docs/adr/0005-sessions-and-roles.md)
- [0006: Locking a tank before changing its stock](docs/adr/0006-tank-locking.md)
- [0007: Dips, late entries and corrections](docs/adr/0007-reconciliation.md)
- [0008: One small server that only pulls images](docs/adr/0008-deployment.md)

See also the [deployment plan](docs/deployment-plan.md) and [checklist](docs/deployment-checklist.md).

The audit log and reconciliation are designed to support audits. This project does not claim compliance with any regulation.

## Known limitations

- Volumes are not corrected for temperature.
- One truck visit fulfils one order in full. Splitting an order across trucks and loading part of an order are left out to keep the demo simple. An order therefore cannot exceed the largest truck's capacity.
- Stock is reserved when loading starts, not when a truck is scheduled.
- A load interrupted partway cannot be aborted or recorded as partial. Its truck keeps the bay, and its stock stays reserved, until the full volume is recorded.
- One Admin is enough to approve an adjustment or a receipt correction. A real depot may want two people.
- Sign-in attempts are counted in memory, so the limits apply to a single API process.
- The per-visitor limit needs a proxy in front of the web app that sets `X-Forwarded-For`. Without one, visitors can forge their address.
- There are no screens for users, products, tanks or trucks. Admin manages them through the API.
- There is no password reset or change.
- Refunds for cancelled orders are not modelled.

## Next steps

Out of scope for this demo: real payments, SMS, GPS tracking, ERP integration, a native mobile app, HSE reporting and AI features.
