# 0005: Server-side sessions and role checks

**Status:** accepted

## Context

The API must know who is calling and what they may do. When an Admin disables a user or changes their role, it should take effect immediately.

## Decision

**Sessions, not JWTs.** Signing in creates a random 256-bit token. The browser holds it in a cookie, and the database stores only its SHA-256 hash. Every request looks up the session and reads the user's current role.

**Cookie settings.** `HttpOnly` hides the token from page scripts. `SameSite=Lax` stops other sites sending it with requests that change data, which defends against cross-site request forgery. `Secure` is on unless switched off for local use.

**Closed by default.** One guard runs before every route. Each route declares `@Public()`, `@SignedIn()` or `@Roles(...)`, and a route that declares nothing is refused. A test holds the full table of routes and roles, and fails if a route is missing from it.

**The browser talks only to Next.js.** Next.js passes the session cookie on to the API. This avoids cross-origin requests, and the web app never makes its own access decisions beyond choosing which links to show.

**Audit entries need a transaction.** `AuditService.record` accepts only an open transaction. Calling it with the plain database connection does not compile, so an entry cannot be saved separately from its change.

**Two sign-in limits.** In any 15 minutes, an email allows 10 attempts, and a visitor's address allows 30 sign-ins of any kind, including demo sign-ins. The first protects one account from many visitors. The second stops one visitor trying many accounts. IPv6 addresses are grouped by /64 network, since one customer usually controls all of it.

**Visitor addresses are trusted selectively.** Sign-ins reach the API through Next.js, which passes on `X-Forwarded-For`. Anyone can send that header, so the API believes it only from the callers in `TRUSTED_PROXIES`.

## Consequences

- Signing out, disabling a user and changing a role all apply on the next request. A JWT would stay valid until it expired.
- Each request costs one extra indexed query.
- Passwords are hashed with Argon2id. Someone could use the email limit to block another person's password sign-in, but one-click demo sign-in is not affected.
- Shared demo accounts cannot be changed, because their logins are public.
- A visitor using the demo Admin account can still create users. Demo mode accepts only `@demo.example` emails, so no real address is shown to other visitors. Names are free text of up to 60 characters, always shown as plain text. Resetting the demo data removes both.
- People sharing one internet address also share its limit of 30 sign-ins.
- The deployment must put a proxy that sets `X-Forwarded-For` in front of Next.js. Otherwise visitors can forge their address.
