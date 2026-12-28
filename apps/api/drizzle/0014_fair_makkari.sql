-- Custom SQL migration file, put your code below! --
-- Pre-tenant login lookup (returns a set; no LIMIT 1 because UNIQUE (tenant_id, email)
-- allows one email to belong to multiple businesses).
CREATE OR REPLACE FUNCTION public.resolve_member_by_email(
  p_email text
)
RETURNS TABLE (
  member_id     uuid,
  tenant_id     uuid,
  password_hash text,
  full_name     text,
  role          public.member_role
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT m.id, m.tenant_id, m.password_hash, m.full_name, m.role
  FROM public.tenant_members m
  WHERE lower(m.email) = lower(p_email)
    AND m.is_active = true;
$$;

REVOKE ALL ON FUNCTION public.resolve_member_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_member_by_email(text) TO app_runtime;