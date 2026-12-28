#!/usr/bin/env bash
# Deletes everything visitors did and loads fresh demo data now. The "reset" container in
# compose.yml does the same every six hours.
set -euo pipefail
cd "${DEPOT_DIR:-/opt/depot}"
docker compose exec -T reset node dist/db/seed/seed.cli.js
