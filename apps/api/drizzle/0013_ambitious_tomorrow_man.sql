-- Custom SQL migration file, put your code below! --

-- Custom security, constraints, indexes, roles, and pre-tenant RPCs

-- 1. Non-owner runtime role without BYPASSRLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

-- 2. ENABLE + FORCE RLS and tenant isolation policies on all tenant-scoped tables
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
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
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON public.%I FOR ALL TO public '
      'USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) '
      'WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

-- 3. Remaining CHECK constraints
ALTER TABLE public.availability_rules
  DROP CONSTRAINT IF EXISTS availability_rules_day_of_week_chk;
ALTER TABLE public.availability_rules
  ADD CONSTRAINT availability_rules_day_of_week_chk
  CHECK (day_of_week BETWEEN 0 AND 6);

ALTER TABLE public.availability_rules
  DROP CONSTRAINT IF EXISTS availability_rules_minutes_chk;
ALTER TABLE public.availability_rules
  ADD CONSTRAINT availability_rules_minutes_chk
  CHECK (start_minutes >= 0 AND end_minutes > start_minutes AND end_minutes <= 1440);

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_time_window_chk;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_time_window_chk
  CHECK (ends_at > starts_at);

-- 4. Partial unique indexes
CREATE UNIQUE INDEX IF NOT EXISTS conversations_one_open_realtime_uidx
  ON public.conversations (tenant_id, customer_identity_id)
  WHERE status <> 'closed';

CREATE UNIQUE INDEX IF NOT EXISTS tenant_calendar_connections_one_active_uidx
  ON public.tenant_calendar_connections (tenant_id, provider)
  WHERE is_active = true;

-- 5. HNSW cosine index for pgvector similarity search
CREATE INDEX IF NOT EXISTS knowledge_chunks_embedding_hnsw_cosine_idx
  ON public.knowledge_chunks
  USING hnsw (embedding vector_cosine_ops);

-- 6. SECURITY DEFINER pre-tenant lookup functions (pinned search_path)
CREATE OR REPLACE FUNCTION public.resolve_channel_tenant(
  p_channel_type channel_type,
  p_external_id  text
)
RETURNS TABLE (tenant_id uuid, credentials_encrypted text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tc.tenant_id, tc.credentials_encrypted
  FROM public.tenant_channels tc
  WHERE tc.channel_type = p_channel_type
    AND tc.external_id = p_external_id
    AND tc.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.resolve_calendar_watch_tenant(
  p_watch_channel_id text
)
RETURNS TABLE (tenant_id uuid, calendar_connection_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.tenant_id, c.id
  FROM public.tenant_calendar_connections c
  WHERE c.watch_channel_id = p_watch_channel_id
    AND c.is_active = true
  LIMIT 1;
$$;

-- 7. Least-privilege grants for app_runtime
GRANT USAGE ON SCHEMA public TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_runtime;

REVOKE ALL ON FUNCTION public.resolve_channel_tenant(channel_type, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_calendar_watch_tenant(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_channel_tenant(channel_type, text) TO app_runtime;
GRANT EXECUTE ON FUNCTION public.resolve_calendar_watch_tenant(text) TO app_runtime;