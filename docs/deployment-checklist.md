# Deployment checklist

To complete before sharing the live link.

- [ ] Only the AWS proxy can be reached from the internet. The web app, API and database ports are closed to it. Without this, a visitor can forge their address and avoid the sign-in limit.
- [ ] The proxy adds the visitor's address to `X-Forwarded-For`, and `TRUSTED_PROXIES` lists only our own servers and proxies.
- [ ] The forged-address test is repeated on AWS: more than 30 sign-ins within 15 minutes, each with a different forged `X-Forwarded-For`. Sign-ins after the 30th are refused.
- [ ] `COOKIE_SECURE` is left on, and the proxy sends `Strict-Transport-Security`.
- [ ] Database passwords are new, and none come from `docker-compose.yml`.
- [ ] The demo data reset interval is agreed and scheduled.
