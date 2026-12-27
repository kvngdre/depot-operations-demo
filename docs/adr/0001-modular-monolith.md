# 0001: Modular monolith

**Status:** accepted

## Context

Recording a load changes a visit, an order, the stock ledger and the audit log. Those changes must all succeed or all fail.

## Decision

Build one NestJS API with one PostgreSQL database, divided into modules by business area. The web app is a separate Next.js application that reaches data only through the API.

## Consequences

- One database transaction covers the whole change. Separate services would need distributed transactions or eventual consistency.
- There is one API to deploy, test and debug.
- Module boundaries rely on discipline, since nothing physically stops one module from reaching into another.
- The API scales as a unit, which is ample for a single depot.
