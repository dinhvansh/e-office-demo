#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -e .env ]]; then
  echo "Smoke install requires a clean checkout without .env." >&2
  exit 1
fi

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-eoffice-install-smoke}"
export BACKEND_PORT="${BACKEND_PORT:-44000}"
export FRONTEND_PORT="${FRONTEND_PORT:-44001}"
export DEMO_ADMIN_PASSWORD="${DEMO_ADMIN_PASSWORD:-SmokeDemoPassword-2026}"

SMOKE_BACKUP_ROOT="$(mktemp -d)"

cleanup() {
  local status=$?
  if [[ "$status" -ne 0 && "${INSTALL_SMOKE_KEEP_CONTAINERS:-false}" == "true" ]]; then
    echo "Retaining failed smoke stack for workflow diagnostics." >&2
    return "$status"
  fi
  docker compose --env-file .env down --volumes --remove-orphans || true
  rm -f .env
  rm -rf "$SMOKE_BACKUP_ROOT"
  return "$status"
}
trap cleanup EXIT

# Exercise production configuration only. Never start a second stack or print its secrets.
(
  export INSTALL_ENV_FILE="$SMOKE_BACKUP_ROOT/prod.env"
  export APP_BASE_URL="https://office.example.test"
  export CORS_ORIGIN="$APP_BASE_URL, https://portal.example.test"
  export NEXT_PUBLIC_API_URL="$APP_BASE_URL/api/v1"
  export NEXT_PUBLIC_API_BASE_URL="$NEXT_PUBLIC_API_URL"
  unset BACKEND_BIND_ADDRESS FRONTEND_BIND_ADDRESS
  for invalid in "http://office.example.test" "ftp://office.example.test" "https://*.example.test"; do
    if CORS_ORIGIN="$invalid" ./install.sh production --no-start; then exit 1; fi
    test ! -e "$INSTALL_ENV_FILE"
  done
  if NEXT_PUBLIC_API_URL="HTTP://office.example.test/api/v1" ./install.sh production --no-start; then exit 1; fi
  test ! -e "$INSTALL_ENV_FILE"
  ./install.sh production --no-start
  grep -qx 'AUTH_COOKIE_SECURE=true' "$INSTALL_ENV_FILE"
  grep -qx 'BACKEND_BIND_ADDRESS=127.0.0.1' "$INSTALL_ENV_FILE"
  grep -qx 'FRONTEND_BIND_ADDRESS=127.0.0.1' "$INSTALL_ENV_FILE"
  rm -f "$INSTALL_ENV_FILE"
)

./install.sh demo

for service in backend outbox-worker; do
  check=(docker compose run --rm --no-deps -T --entrypoint node)
  "${check[@]}" "$service" scripts/check-deploy-env.cjs
  if result="$("${check[@]}" -e CORS_ORIGIN=http://invalid.example.test "$service" scripts/check-deploy-env.cjs 2>&1)"; then
    exit 1
  fi
  [[ "$result" == *CORS_ORIGIN* && "$result" != *invalid.example.test* ]]
done

curl --fail --silent "http://localhost:${BACKEND_PORT}/health" >/dev/null
curl --fail --silent "http://localhost:${FRONTEND_PORT}/" >/dev/null

LOGIN_RESPONSE="$(
  curl --fail --silent \
    -H 'Content-Type: application/json' \
    -d "{\"email\":\"admin@acme.local\",\"password\":\"${DEMO_ADMIN_PASSWORD}\"}" \
    "http://localhost:${BACKEND_PORT}/api/v1/auth/login"
)"
node -e '
  const result = JSON.parse(process.argv[1]);
  if (result.success !== true || !result.data?.tokens?.accessToken) process.exit(1);
' "$LOGIN_RESPONSE"

./scripts/backup.sh "$SMOKE_BACKUP_ROOT"
BACKUP_DIR="$(find "$SMOKE_BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
test -n "$BACKUP_DIR"
./scripts/restore.sh "$BACKUP_DIR" --yes

for _ in $(seq 1 60); do
  if curl --fail --silent "http://localhost:${BACKEND_PORT}/health" >/dev/null; then
    break
  fi
  sleep 2
done
curl --fail --silent "http://localhost:${BACKEND_PORT}/health" >/dev/null

curl --fail --silent \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"admin@acme.local\",\"password\":\"${DEMO_ADMIN_PASSWORD}\"}" \
  "http://localhost:${BACKEND_PORT}/api/v1/auth/login" >/dev/null

echo "Install, health, login, backup, and restore smoke checks passed."
