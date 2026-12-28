# 0009: Resetting the demo data every six hours

**Status:** accepted

## Context

Anyone can sign in to the demo and change it. The data must go back to a known state often, and "today's trucks" must stay current. Someone may be using the system at that moment.

## Decision

- **When:** 00:00, 06:00, 12:00 and 18:00 in Lagos. Midnight is one of them, so the trucks are always today's.
- **Who:** a separate container that sleeps until each reset. It holds the database owner's password, which the API must never have ([0003](0003-append-only-ledger.md), [0004](0004-database-enforced-rules.md)). There is no web address that triggers a reset.
- **One transaction.** Visitors see the old data or the new data, never half of each. If a reset fails, the old data stays, and it is tried again after a minute, up to five times.
- **Demo accounts stay signed in.** They have the same ids after every reset, so their sessions are put back. Accounts that visitors created are gone, and so are their sessions.
- **The reset gives way.** It needs every table at once. If a request is halfway, the reset lets go after half a second and tries again, so the visitor's request is not the one cancelled.
- **The time is shown on every page.** The API and the reset container calculate it with the same function. An open page loads its data again shortly after a reset.

## Consequences

- Work in progress is lost. The page for a removed record says that a reset may be the reason.
- The audit log and stock history are cleared too. This is the only way they are ever removed, and a real system would have no such process.
- The time shown is the planned one. If the reset container stopped, the page would not say so.
