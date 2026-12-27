# 0008: One small server that only pulls images

**Status:** accepted

## Context

The demo needs a public HTTPS link, on a small budget, run by one person.

## Decision

- One EC2 server runs everything with Docker Compose. Only Caddy publishes ports.
- **Caddy is the proxy**, because it gets and renews HTTPS certificates by itself.
- **GitHub Actions builds the images** for ARM64, tests them, and publishes the same images after a merge. The server only pulls them.
- **A visitor's address is protected twice.** Caddy replaces any `X-Forwarded-For` header a visitor sends. The API believes that header only when it comes from the web app, which has a fixed private address.
- **The API and database have no route to or from the internet.** They sit on an internal network.
- **Passwords are created on the server** by the set-up script, and kept in a file only root can read.

## Consequences

- If the server stops, the site is down. That is acceptable for a demo.
- There are no backups, because the data is fictional and is reset anyway.
- CI proves the whole set-up on an ARM64 machine: the published ports, the browser tests through Caddy, memory use and the forged-address test.
- If a load balancer is ever placed in front of Caddy, both address settings must change, and the forged-address test must be run again.
