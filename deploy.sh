#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "Missing .env. Follow INSTALL-PRODUCTION.md first." >&2
  exit 1
fi
if grep -q '^AUTO_INIT_DB=true$' .env && [[ "${ALLOW_DEMO_AUTO_INIT:-false}" != "true" ]]; then
  echo "Refusing retained deployment while AUTO_INIT_DB=true." >&2
  exit 1
fi

# Retained HTTPS deployments may predate the secure cookie setting.
if [[ "${1:-}" == production ]]; then
  export AUTH_COOKIE_SECURE=true
  # Opt in the managed E-Office VPS only. Respect explicit operator settings.
  if [[ "${COMPOSE_PROJECT_NAME:-}" == eoffice && "$(readlink -f .env)" == /etc/eoffice/eoffice.env ]] &&
     ! grep -Eq '^[[:space:]]*(export[[:space:]]+)?APPLICATIONS_ENABLED[[:space:]]*=' .env; then
    export APPLICATIONS_ENABLED="${APPLICATIONS_ENABLED-true}"
  fi
fi

compose=(docker compose)
if grep -q '^S3_ENDPOINT=http://minio:9000$' .env; then
  compose+=(-f docker-compose.yml -f docker-compose.minio.yml)
fi
PROXY_NETWORK_NAME_VALUE="$(sed -n 's/^PROXY_NETWORK_NAME=//p' .env | tail -n 1)"
if [[ -n "$PROXY_NETWORK_NAME_VALUE" ]]; then
  if [[ ! "$PROXY_NETWORK_NAME_VALUE" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]]; then
    echo "Invalid PROXY_NETWORK_NAME." >&2
    exit 1
  fi
  docker network inspect "$PROXY_NETWORK_NAME_VALUE" >/dev/null
  compose+=(-f docker-compose.yml -f docker-compose.proxy.yml)
fi

"${compose[@]}" version >/dev/null
"${compose[@]}" config --quiet

# Validate both effective service environments without migrating or starting workers.
"${compose[@]}" build
for service in backend outbox-worker; do
  echo "Validating $service configuration"
  "${compose[@]}" run --rm --no-deps -T --entrypoint node "$service" scripts/check-deploy-env.cjs
done

if [[ "${SKIP_BACKUP:-false}" != "true" ]] &&
  "${compose[@]}" ps --status running --services | grep -qx db; then
  ./scripts/backup.sh
fi

diagnose() {
  "${compose[@]}" ps -a --format '{{.Service}} {{.State}} {{.Health}} {{.ExitCode}}' >&2 || true
  # Never forward application logs or complete exception messages to public CI.
  "${compose[@]}" logs --no-color --tail=100 backend outbox-worker 2>&1 |
    grep -Eo 'P[1-5][0-9]{3}|ECONNREFUSED|ENOTFOUND|EACCES|ENOSPC|MODULE_NOT_FOUND|ZodError' |
    sort -u >&2 || true
}

if ! "${compose[@]}" up -d --no-build; then
  diagnose
  exit 1
fi

BACKEND_PORT_VALUE="$(sed -n 's/^BACKEND_PORT=//p' .env | tail -n 1)"
BACKEND_PORT_VALUE="${BACKEND_PORT_VALUE:-4000}"
for _ in $(seq 1 90); do
  if curl --fail --silent "http://localhost:${BACKEND_PORT_VALUE}/health" >/dev/null; then
    "${compose[@]}" ps
    echo "Deployment completed."
    exit 0
  fi
  sleep 2
done

echo "Backend did not become healthy after deployment." >&2
diagnose
exit 1
