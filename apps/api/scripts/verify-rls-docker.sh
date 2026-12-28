#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

CONTAINER_NAME="amo-rls-verify-$$"
PG_PORT="${RLS_PG_PORT:-55432}"
PG_USER="postgres"
PG_PASSWORD="postgres"
PG_DB="amogelang"
RUNTIME_USER="app_runtime"
RUNTIME_PASSWORD="${RUNTIME_PASSWORD:-app_runtime}"

cleanup() {
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run -d --rm \
  --name "$CONTAINER_NAME" \
  -e "POSTGRES_USER=${PG_USER}" \
  -e "POSTGRES_PASSWORD=${PG_PASSWORD}" \
  -e "POSTGRES_DB=${PG_DB}" \
  -p "${PG_PORT}:5432" \
  pgvector/pgvector:pg16 >/dev/null

echo "Waiting for Postgres on port ${PG_PORT}..."
for _ in $(seq 1 30); do
  if docker exec "$CONTAINER_NAME" pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

export ADMIN_DATABASE_URL="postgresql://${PG_USER}:${PG_PASSWORD}@localhost:${PG_PORT}/${PG_DB}"
export RUNTIME_DATABASE_URL="postgresql://${RUNTIME_USER}:${RUNTIME_PASSWORD}@localhost:${PG_PORT}/${PG_DB}"

echo "Applying migrations..."
(
  cd "$API_DIR"
  DATABASE_URL="$ADMIN_DATABASE_URL" npx drizzle-kit migrate
)

# If your migration creates app_runtime without a password, set it for the ephemeral check:
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "ALTER ROLE ${RUNTIME_USER} WITH PASSWORD '${RUNTIME_PASSWORD}';" >/dev/null

echo "Running RLS verification..."
npx jest --config test/jest-e2e.json test/rls-integration.e2e-spec.ts