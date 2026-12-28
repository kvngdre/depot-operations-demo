# 0010: Live updates over WebSockets

**Status:** accepted

## Context

Several people work on the same order at once: a customer waits, Finance confirms, Operations loads. Each should see the others' changes within about two seconds, without reloading. A customer must never learn about another company's orders.

## Decision

1. **Messages say only "orders changed" or "stock changed".** The page then loads its data again through the normal API, so roles are checked in one place. A message that reached the wrong person would reveal nothing. Customers are told only about their own company's orders.
2. **PostgreSQL makes the announcement**, with `NOTIFY` inside the transaction that makes the change. It is sent only if the transaction commits. The audit log already records every change in its transaction, so the announcement is made there too, and a new feature cannot forget it. The demo reset runs in another container, and is heard in the same way.
3. **The browser connects through the web app**, which passes `/live` on. The API stays private ([0005](0005-sessions-and-roles.md)).
4. **The API checks each connection itself.** Nest's guards run for routes only. It needs a valid session and an `Origin` header that names our own site, because another site could otherwise open a connection with a visitor's cookie. Every 25 seconds it checks the session again and drops connections that stopped answering.
5. **There are limits:** 10 connections for each session and 500 in total.
6. **Losing a connection is normal.** The page says "Reconnecting", tries again after 1 to 30 seconds, and loads its data again once connected. The API does the same if it loses its link to the database, and then tells every page to catch up.
7. **The package is `ws`.** Nest's own WebSocket packages are built on it, and its guards would not have covered the connection either. There is one kind of message, in one direction.

## In the browser

- Refreshing keeps whatever was typed into a form.
- Changes that arrive together cause one refresh. A hidden tab waits until someone looks at it.
- The audit log does not refresh, because entries that move while being read are a nuisance.

## Alternatives considered

- **Asking every few seconds** needs no connection, but is slower to show changes and asks when nothing has happened.
- **Server-sent events** would also have worked, since messages go one way. The brief asked for WebSockets.
- **Announcing from the API's own memory** would miss the reset, and would stop working with a second API process.

## Consequences

- Every change makes the open pages it concerns load again. That suits a depot with a few dozen screens. A larger one would need finer messages.
- `NOTIFY` makes commits that announce something queue briefly. This matters at thousands of changes a second, not here.
- The web app's address for the API is fixed when its image is built, because Next.js reads it then.
- Changes to users, products and trucks are not announced.
- If the connection cannot be made, the app still works, and pages are reloaded by hand.
