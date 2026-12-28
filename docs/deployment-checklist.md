# Deployment checklist

To complete before sharing the live link. The [deployment plan](deployment-plan.md) explains each step.

- [ ] Only Caddy can be reached from the internet. On the server, `sudo bash /opt/depot/check.sh ports` lists one container with ports 80 and 443. From another computer, ports 22, 3000, 3001 and 5432 do not answer.
- [ ] The AWS firewall ("security group") lets in only ports 80 and 443. SSH (22) is not listed. The server has no IPv6 address.
- [ ] `TRUSTED_PROXIES` is `172.30.1.10`, the web app's fixed private address, and nothing else. The Caddyfile has no `trusted_proxies` setting.
- [ ] The forged-address test passes against the live link, from a computer outside AWS: `E2E_BASE_URL=https://<address> pnpm --filter e2e forged-address`. The computer it runs from cannot sign in for 15 minutes afterwards.
- [ ] `COOKIE_SECURE` is not set, so it stays on. The site sends `Strict-Transport-Security`, and `http://` leads to `https://`.
- [ ] `/opt/depot/.env` was created by the set-up script and is readable only by root. No password comes from `docker-compose.yml`, and none was pasted anywhere.
- [ ] `sudo bash /opt/depot/check.sh memory` passes after the browser tests.
- [ ] The page shows the next reset time, and `sudo docker logs depot-reset-1` shows the same one.
- [ ] Pages show "Live", and an order changed in one browser changes in another without a reload.
- [ ] The budget alert is on.
