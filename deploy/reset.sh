#!/usr/bin/env bash
# Deletes everything visitors did and loads fresh demo data. To run it on a schedule, see
# docs/deployment-plan.md.
set -euo pipefail
cd "${DEPOT_DIR:-/opt/depot}"
docker compose run --rm --no-deps seed node dist/db/seed/seed.cli.js
