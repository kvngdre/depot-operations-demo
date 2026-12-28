#!/usr/bin/env bash
# Looks through every layer of an image for anything private: bash check-image.sh <image>...
# A file deleted in a later layer is still in the image, so the final files alone are not enough.
set -euo pipefail
# Compare bytes. In some languages, grep skips files that hold characters it does not expect.
export LC_ALL=C

# Files that should never be in an image, wherever they are.
names='(^|/)(\.env(\..*)?|\.git|\.netrc|\.pgpass|\.npmrc|\.ssh|\.aws|\.docker|\.kube|id_(rsa|dsa|ecdsa|ed25519)|credentials|docker-compose\.yml|.*\.(pem|key|p12|pfx|sql\.gz|dump))$'
# Public files from the Node.js and Alpine Linux base image, and one package's README. Random bytes
# in the node program happen to look like keys, and the rest name their authors or show examples.
# Our own files are all in /app.
public='^(\./)?(etc/ssl[0-9.]*/|usr/local/|opt/yarn-v[0-9.]+/|usr/share/udhcpc/|app/node_modules/\.pnpm/pg-connection-string@[0-9.]+/node_modules/pg-connection-string/README\.md:)'
# Keys and tokens by their shape, and database addresses with a password.
contents='-----BEGIN [A-Z ]*PRIVATE KEY-----[[:space:]]*[A-Za-z0-9+/=]{40}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50}|xox[abpr]-[0-9A-Za-z-]{20}|npm_[A-Za-z0-9]{36}|postgres(ql)?://[a-z_]+:[^@$ {}"'"'"'`]+@'
# Personal email addresses. Published packages name their authors, so those are left out.
emails='[A-Za-z0-9._+-]+@(gmail|yahoo|outlook|hotmail|icloud)\.com'

found=0
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

for image in "$@"; do
  echo "== $image"
  docker inspect "$image" --format 'Environment: {{json .Config.Env}}'
  docker inspect "$image" --format 'Labels: {{json .Config.Labels}}'
  dir=$(mktemp -d -p "$work")
  docker save "$image" | tar -x -C "$dir"

  layers=0
  while read -r blob; do
    tar -tf "$blob" >"$dir/files" 2>/dev/null || continue
    layers=$((layers + 1))
    if grep -E "$names" "$dir/files" | grep -vE "$public"; then
      echo '^ files that should not be here' >&2
      found=1
    fi
    mkdir "$dir/layer"
    tar -x --no-same-owner --no-same-permissions --exclude='dev/*' -C "$dir/layer" -f "$blob"
    # Settings and build commands are in blobs that are not layers, and are searched below.
    if (
      cd "$dir/layer"
      grep -rEoaz -- "$contents" . | tr '\0' '\n' || true
      grep -rEoa --exclude-dir=node_modules -- "$emails" . || true
    ) | grep -vE "$public|^$"; then
      echo '^ text that looks private' >&2
      found=1
    fi
    chmod -R u+rwX "$dir/layer"
    rm -rf "$dir/layer"
  done < <(find "$dir/blobs" -type f)
  if grep -rEoI --exclude=files -- "$contents|[A-Z_]*(PASSWORD|SECRET|TOKEN)[A-Z_]*=[^\"]+" "$dir"; then
    echo '^ settings or build commands that look private' >&2
    found=1
  fi
  echo "Searched $layers layers."
  [[ $layers -gt 0 ]]
done
exit "$found"
