#!/usr/bin/env bash
# Sets up the demo on a new Ubuntu server, or updates it to the newest images when run again.
#
#   sudo bash setup.sh depot.example.com
#
# It creates the passwords here, on the server. They are never shown or sent anywhere.
set -euo pipefail

site=${1:-}
dir=${DEPOT_DIR:-/opt/depot}
# A trial run can use local files in place of the published ones.
source=${DEPOT_SOURCE:-https://raw.githubusercontent.com/kvngdre/depot-operations-demo/main/deploy}

if [[ $EUID -ne 0 ]]; then
  echo 'Run this with sudo.' >&2
  exit 1
fi
if [[ ! $site =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]]; then
  echo 'Give the web address without https://, for example: sudo bash setup.sh depot.example.com' >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo 'Installing Docker...'
  apt-get update -q
  apt-get install -qy docker.io docker-compose-v2
fi

# Room to breathe if memory runs short for a moment.
if [[ -z $(swapon --noheadings --show) ]]; then
  fallocate -l 1G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

mkdir -p "$dir"
cd "$dir"
for file in compose.yml Caddyfile reset.sh check.sh; do
  if [[ $source == https://* ]]; then
    curl --fail --silent --show-error --location "$source/$file" --output "$file"
  else
    cp "$source/$file" "$file"
  fi
done

# Kept on later runs, because the database was created with these passwords.
if [[ ! -f .env ]]; then
  random() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
  umask 077
  cat >.env <<EOF
OWNER_DB_PASSWORD=$(random)
APP_DB_PASSWORD=$(random)
DEMO_PASSWORD=$(random)
EOF
  echo 'Created new passwords in .env, readable only by root.'
fi
sed -i '/^SITE_ADDRESS=/d' .env
echo "SITE_ADDRESS=$site" >>.env

docker compose up --detach --remove-orphans --wait --wait-timeout 300
docker image prune --force >/dev/null
echo "Running at https://$site"
