# Depot Operations Demo

A petroleum depot stores fuel in large tanks and loads it onto trucks. This web app runs that work: orders, the truck schedule, loading, stock, and the daily check that the fuel in the tanks matches the records.

**All companies, people, trucks and volumes are fictional.**

|                       |                                                   |
| --------------------- | ------------------------------------------------- |
| **Try it**            | On your own computer, with [one command](#run-it) |
| **Walkthrough video** | _Link to follow_                                  |
| **Built with**        | Next.js, NestJS, TypeScript, PostgreSQL, Docker   |

![Dashboard with an open variance and tank levels](docs/images/dashboard.png)

## The problem

Fuel goes missing in small amounts: a meter that reads low, a spill nobody wrote down, a delivery note typed in wrongly. Paper and spreadsheets make this hard to see, because figures can be changed later and nobody can say who changed them.

This system answers three questions:

1. **Where is my order?** Customers follow it from payment to dispatch.
2. **Can this truck load now?** Two trucks cannot book the same bay at the same time, or be promised the same fuel.
3. **Does the tank hold what the records say?** Each dip (a measurement of the tank) is compared with the records. A large difference stays open until Admin explains it, and small ones are added up, so a slow loss shows.

## Try it in three minutes

[Start it](#run-it), then open http://localhost:3000. Every role is one click on the sign-in page. Open one role in a normal window and another in a private one to see changes arrive by themselves.

1. **Admin:** the dashboard opens on a shortage in tank TK-02. Select "Review and close" to see how the figure was worked out.
2. **Admin:** open Reconciliation and look at TK-04. Every period was within the limit, but all ten were short.
3. **Operations:** open Orders and move one along: approve it, give it a truck, load it.
4. **Customer:** place an order. It can see only its own company's orders.
5. **Admin:** the audit log shows who did all of that.

| Reconciliation, line by line                                               | On a phone                                                |
| -------------------------------------------------------------------------- | --------------------------------------------------------- |
| ![The sum behind a shortage, step by step](docs/images/reconciliation.png) | ![Operations dashboard on a phone](docs/images/phone.png) |

![Truck schedule by bay and hour](docs/images/schedule.png)

## Architecture

```mermaid
flowchart TB
    visitor([Visitor's browser])
    subgraph server["One server, Docker Compose"]
        caddy["Caddy<br/>HTTPS, the only public part"]
        web["Web app<br/>Next.js"]
        api["API<br/>NestJS, all rules and roles"]
        db[("PostgreSQL<br/>stock ledger, audit log")]
        reset["Reset<br/>every six hours"]
    end
    visitor -- HTTPS and WebSocket --> caddy --> web
    web -- "REST, and live updates" --> api
    api -- "restricted database role" --> db
    reset -- "owner database role" --> db
```

- **The browser never talks to the API.** The web app calls it on the visitor's behalf, so the API needs no public address. Scripts in the page cannot read the session cookie.
- **The API decides everything.** The screens hide what a role cannot do, but the API checks every request again.
- **Pages update themselves.** PostgreSQL announces each saved change, and the API tells the open pages that may know about it. They then load their data again through the normal checks.
- **The API cannot rewrite history.** Its database role can add stock and audit entries, but not change or delete them.
- **One API, split into modules** for orders, visits, stock, reconciliation, users and audit. The web app's types are generated from the API's OpenAPI description.

GitHub Actions tests every change, builds the images for the server's ARM64 processor and publishes them after a merge. A server only has to pull them.

## Key decisions

| Decision                                                                                                                | Why                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Stock is a ledger](docs/adr/0003-append-only-ledger.md): signed entries that are only ever added                       | The balance is always the sum of its history. Mistakes are corrected by new entries, not edits. |
| [The tank is locked before its stock is read](docs/adr/0006-tank-locking.md)                                            | Without the lock, two trucks loading at once took a tank to -30,000 litres in a trial.          |
| [A dip counts everything that happened before it](docs/adr/0007-reconciliation.md)                                      | A delivery entered late is recorded but never counted twice, and past periods do not change.    |
| [The database enforces key rules itself](docs/adr/0004-database-enforced-rules.md), such as no overlapping bay bookings | They hold even if the application has a bug.                                                    |
| [Sessions are kept on the server](docs/adr/0005-sessions-and-roles.md)                                                  | A disabled account or a changed role takes effect at once.                                      |
| [One API, not many services](docs/adr/0001-modular-monolith.md)                                                         | A loading updates the truck, order, stock and audit log together, or not at all.                |
| [Drizzle for database access](docs/adr/0002-drizzle.md)                                                                 | Typed queries, with migrations in plain SQL.                                                    |
| [One small server that only pulls images](docs/adr/0008-deployment.md)                                                  | Cheap and simple. If it stops, the demo is down, which is acceptable here.                      |
| [Live messages carry no data](docs/adr/0010-live-updates.md), only word that something changed                          | Roles are checked in one place, and nobody hears of a change that was undone.                   |
| [The demo resets while people use it](docs/adr/0009-demo-reset.md)                                                      | Visitors stay signed in, and their requests are not cut off.                                    |

## Set up

### Run it

You need Docker.

```bash
docker compose up
```

| Address                      | What it is        |
| ---------------------------- | ----------------- |
| http://localhost:3000        | Web app           |
| http://localhost:3001/docs   | API documentation |
| http://localhost:3001/health | Health check      |

No `.env` file is needed. The passwords in `docker-compose.yml` are for local use only. Data is not reset on a schedule here.

### Develop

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
| `pnpm --filter e2e demo-reset`  | Tests a reset while people are signed in. It deletes the data in the system it runs against.                                                        |
| `pnpm lint`, `pnpm typecheck`   | Static checks                                                                                                                                       |
| `pnpm demo:reset`               | Deletes everything and reloads the demo data. Refuses to run unless `DEMO_MODE=true`.                                                               |
| `pnpm --filter api db:generate` | Creates a migration after a schema change                                                                                                           |

### Deploy

The [deployment plan](docs/deployment-plan.md) has the steps, costs and memory use, and the [checklist](docs/deployment-checklist.md) covers what to verify before sharing the link.

## Structure

| Path              | Contents                             |
| ----------------- | ------------------------------------ |
| `apps/api`        | NestJS API                           |
| `apps/api/src/db` | Schema, migrations and demo data     |
| `apps/web`        | Next.js web app                      |
| `e2e`             | Browser end-to-end tests             |
| `deploy`          | What the server runs                 |
| `docs/adr`        | Records of the main design decisions |

## Known limitations

- Volumes are not corrected for temperature.
- One truck visit fulfils one order in full. Splitting an order across trucks and loading part of an order are left out to keep the demo simple. An order therefore cannot exceed the largest truck's capacity.
- Stock is reserved when loading starts, not when a truck is scheduled.
- A load interrupted partway cannot be aborted or recorded as partial. Its truck keeps the bay, and its stock stays reserved, until the full volume is recorded.
- One Admin is enough to approve an adjustment or a receipt correction. A real depot may want two people.
- Each change makes the open pages it concerns load again. A large depot would need finer updates. The audit log does not update by itself.
- It is not deployed. The files to run it on one small server are ready and tested, but that server would have no backups, and its data would reset every six hours.
- Sign-in attempts are counted in memory, so the limits apply to a single API process.
- The per-visitor sign-in limit needs a proxy in front of the web app that sets `X-Forwarded-For`. Without one, visitors can forge their address.
- There are no screens for users, products, tanks or trucks. Admin manages them through the API.
- There is no password reset or change.
- Refunds for cancelled orders are not modelled.

The audit log and reconciliation are designed to support audits. This project does not claim compliance with any regulation.

## Next steps

Deploying it to AWS, following the [deployment plan](docs/deployment-plan.md).

Out of scope for this demo: real payments, SMS, GPS tracking, ERP integration, a native mobile app, HSE reporting and AI features.
