#!/usr/bin/env bash
set -euo pipefail

# Requires:
#   ADMIN_DATABASE_URL   - migration-owner / superuser Postgres connection string
#   RUNTIME_DATABASE_URL - app_runtime Postgres connection string (NOBYPASSRLS, non-owner)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${SCRIPT_DIR}/../../../.env"

if [ -f "$ENV_FILE" ]; then
  ADMIN_WAS_SET="${ADMIN_DATABASE_URL+x}"
  RUNTIME_WAS_SET="${RUNTIME_DATABASE_URL+x}"
  SAVED_ADMIN_URL="${ADMIN_DATABASE_URL:-}"
  SAVED_RUNTIME_URL="${RUNTIME_DATABASE_URL:-}"

  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a

  [ -n "$ADMIN_WAS_SET" ] && export ADMIN_DATABASE_URL="$SAVED_ADMIN_URL"
  [ -n "$RUNTIME_WAS_SET" ] && export RUNTIME_DATABASE_URL="$SAVED_RUNTIME_URL"
fi

: "${ADMIN_DATABASE_URL:?Set ADMIN_DATABASE_URL}"
: "${RUNTIME_DATABASE_URL:?Set RUNTIME_DATABASE_URL}"

TENANT_A="11111111-2222-4333-8444-555555555555"
TENANT_B="99999999-2222-4333-8444-555555555555"
CUSTOMER_A="22222222-3333-4444-8555-666666666666"
CUSTOMER_B="88888888-3333-4444-8555-666666666666"
LEAK_CUSTOMER="77777777-2222-4333-8444-555555555555"

cleanup() {
  local code=$?
  trap - EXIT
  psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=0 -q <<SQL >/dev/null 2>&1 || true
DELETE FROM public.customers WHERE id IN ('${CUSTOMER_A}', '${CUSTOMER_B}', '${LEAK_CUSTOMER}');
DELETE FROM public.tenants WHERE id IN ('${TENANT_A}', '${TENANT_B}');
SQL
  exit "$code"
}

trap cleanup EXIT

echo "1. Checking app_runtime role attributes (non-owner, no BYPASSRLS)..."
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -c "
SELECT rolname, rolsuper, rolbypassrls
FROM pg_roles
WHERE rolname = 'app_runtime';"

echo "2. Checking RLS and FORCE RLS on tenant-scoped tables..."
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -c "
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = ANY (ARRAY[
    'tenant_members',
    'tenant_channels',
    'customers',
    'customer_identities',
    'conversations',
    'messages',
    'catalog_items',
    'knowledge_chunks',
    'tenant_calendar_connections',
    'availability_rules',
    'bookings'
  ])
ORDER BY c.relname;"

echo "3. Seeding two tenants and customers as admin..."
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 <<SQL
INSERT INTO public.tenants (id, name, slug, status, settings)
VALUES
  ('${TENANT_A}', 'Tenant A', 'tenant-a', 'active', '{}'::jsonb),
  ('${TENANT_B}', 'Tenant B', 'tenant-b', 'active', '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.customers (id, tenant_id, full_name)
VALUES
  ('${CUSTOMER_A}', '${TENANT_A}', 'Customer A'),
  ('${CUSTOMER_B}', '${TENANT_B}', 'Customer B')
ON CONFLICT (id) DO NOTHING;
SQL

echo "4. Verifying unset app.current_tenant_id returns 0 rows under app_runtime..."
UNSET_COUNT=$(psql "$RUNTIME_DATABASE_URL" -v ON_ERROR_STOP=1 -tAc "SELECT count(*) FROM public.customers;")
test "$UNSET_COUNT" -eq 0

echo "5. Verifying matching tenant_id sees only its own rows..."
COUNT_A=$(psql "$RUNTIME_DATABASE_URL" -v ON_ERROR_STOP=1 -tAc "
BEGIN;
SELECT set_config('app.current_tenant_id', '${TENANT_A}', true);
SELECT count(*) FROM public.customers;
COMMIT;" | awk '/^[0-9]+$/ { print }')
test "$COUNT_A" -eq 1

echo "6. Verifying cross-tenant INSERT is blocked by WITH CHECK..."
if psql "$RUNTIME_DATABASE_URL" -v ON_ERROR_STOP=1 -q <<SQL 2>/dev/null
BEGIN;
SELECT set_config('app.current_tenant_id', '${TENANT_A}', true);
INSERT INTO public.customers (id, tenant_id, full_name)
VALUES ('${LEAK_CUSTOMER}', '${TENANT_B}', 'Leak Attempt');
COMMIT;
SQL
then
  echo "FAIL: cross-tenant INSERT succeeded"
  exit 1
fi

echo "RLS verification passed."