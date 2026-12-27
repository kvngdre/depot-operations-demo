#!/usr/bin/env bash
# Checks a running system on its own server: bash check.sh ports | memory
set -euo pipefail

case ${1:-} in
  ports)
    published=$(docker ps --filter label=com.docker.compose.project=depot --format '{{.Names}} {{.Ports}}' | grep -- '->' || true)
    echo "$published"
    # One line means one container publishes ports, and it must be the proxy.
    [[ $(wc -l <<<"$published") -eq 1 && $published == depot-proxy-1\ * ]]
    [[ $(grep -oE ':[0-9]+->' <<<"$published" | sort -u | tr -d '\n') == ':443->:80->' ]]
    ;;
  memory)
    # The most each container has used since it started, which includes start-up and the tests.
    total=0
    for name in $(docker ps --filter label=com.docker.compose.project=depot --format '{{.Names}}'); do
      peak=$(($(docker exec "$name" cat /sys/fs/cgroup/memory.peak) / 1048576))
      killed=$(docker exec "$name" sed -n 's/^oom_kill //p' /sys/fs/cgroup/memory.events)
      echo "$name peak ${peak} MB, stopped for lack of memory ${killed} times"
      total=$((total + peak))
      [[ $killed -eq 0 ]]
    done
    # A 2 GB server, less about 600 MB for Ubuntu and Docker.
    echo "Total ${total} MB of 1400 MB"
    [[ $total -le 1400 ]]
    ;;
  *)
    echo 'Usage: bash check.sh ports | memory' >&2
    exit 1
    ;;
esac
