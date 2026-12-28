import { Pool } from 'pg';

const ADMIN_DATABASE_URL = process.env.ADMIN_DATABASE_URL;
const RUNTIME_DATABASE_URL = process.env.RUNTIME_DATABASE_URL;

const describeIfDb =
  ADMIN_DATABASE_URL && RUNTIME_DATABASE_URL ? describe : describe.skip;

const TENANT_A = '11111111-2222-4333-8444-555555555555';
const TENANT_B = '99999999-2222-4333-8444-555555555555';
const CUSTOMER_A = '22222222-3333-4444-8555-666666666666';
const CUSTOMER_B = '88888888-3333-4444-8555-666666666666';
const LEAK_CUSTOMER = '77777777-2222-4333-8444-555555555555';

const CHANNEL_A = '33333333-2222-4333-8444-555555555555';
const CAL_CONN_A = '44444444-2222-4333-8444-555555555555';
const MEMBER_A = '55555555-2222-4333-8444-555555555555';
const CHANNEL_EXTERNAL_ID = 'rls-verify-phone-a';
const WATCH_CHANNEL_ID = 'rls-verify-watch-a';
const MEMBER_EMAIL_A = 'rls-verify-a@example.com';

const TENANT_SCOPED_TABLES = [
  'availability_rules',
  'bookings',
  'catalog_items',
  'conversations',
  'customer_identities',
  'customers',
  'knowledge_chunks',
  'messages',
  'tenant_calendar_connections',
  'tenant_channels',
  'tenant_members',
];

const LOOKUP_FUNCTIONS = [
  'resolve_channel_tenant',
  'resolve_calendar_watch_tenant',
  'resolve_member_by_email',
];

describeIfDb('PostgreSQL RLS & Security Integration', () => {
  let adminPool: Pool;
  let runtimePool: Pool;

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: ADMIN_DATABASE_URL });
    runtimePool = new Pool({ connectionString: RUNTIME_DATABASE_URL });

    // Seed isolated test fixtures as admin (tenants first for FKs)
    await adminPool.query(
      `
      INSERT INTO public.tenants (id, name, slug, status, settings)
      VALUES
        ($1, 'Tenant A', 'tenant-a', 'active', '{}'::jsonb),
        ($2, 'Tenant B', 'tenant-b', 'active', '{}'::jsonb)
      ON CONFLICT (id) DO NOTHING;
      `,
      [TENANT_A, TENANT_B],
    );

    await adminPool.query(
      `
      INSERT INTO public.customers (id, tenant_id, full_name)
      VALUES
        ($1, $2, 'Customer A'),
        ($3, $4, 'Customer B')
      ON CONFLICT (id) DO NOTHING;
      `,
      [CUSTOMER_A, TENANT_A, CUSTOMER_B, TENANT_B],
    );

    await adminPool.query(
      `
      INSERT INTO public.tenant_channels (
        id, tenant_id, channel_type, external_id, credentials_encrypted, is_active
      )
      VALUES ($1, $2, 'whatsapp', $3, 'test-encrypted-creds', true)
      ON CONFLICT (id) DO NOTHING;
      `,
      [CHANNEL_A, TENANT_A, CHANNEL_EXTERNAL_ID],
    );

    await adminPool.query(
      `
      INSERT INTO public.tenant_calendar_connections (
        id, tenant_id, provider, access_token_encrypted, refresh_token_encrypted, watch_channel_id, is_active
      )
      VALUES ($1, $2, 'google_calendar', 'test-encrypted-token', 'test-encrypted-refresh-token', $3, true)
      ON CONFLICT (id) DO NOTHING;
      `,
      [CAL_CONN_A, TENANT_A, WATCH_CHANNEL_ID],
    );

    await adminPool.query(
      `
      INSERT INTO public.tenant_members (
        id, tenant_id, email, password_hash, full_name, role, is_active
      )
      VALUES ($1, $2, $3, 'test-password-hash', 'Owner A', 'owner', true)
      ON CONFLICT (id) DO NOTHING;
      `,
      [MEMBER_A, TENANT_A, MEMBER_EMAIL_A],
    );
  });

  afterAll(async () => {
    try {
      await adminPool.query(
        `DELETE FROM public.tenant_members WHERE id = $1`,
        [MEMBER_A],
      );
      await adminPool.query(
        `DELETE FROM public.tenant_calendar_connections WHERE id = $1`,
        [CAL_CONN_A],
      );
      await adminPool.query(
        `DELETE FROM public.tenant_channels WHERE id = $1`,
        [CHANNEL_A],
      );
      await adminPool.query(
        `DELETE FROM public.customers WHERE id = ANY($1::uuid[])`,
        [[CUSTOMER_A, CUSTOMER_B, LEAK_CUSTOMER]],
      );
      await adminPool.query(
        `DELETE FROM public.tenants WHERE id = ANY($1::uuid[])`,
        [[TENANT_A, TENANT_B]],
      );
    } finally {
      await Promise.all([adminPool.end(), runtimePool.end()]);
    }
  });

  it('configures app_runtime as non-superuser with NOBYPASSRLS', async () => {
    const { rows } = await adminPool.query(`
      SELECT rolname, rolsuper, rolbypassrls
      FROM pg_roles
      WHERE rolname = 'app_runtime';
    `);

    expect(rows).toEqual([
      {
        rolname: 'app_runtime',
        rolsuper: false,
        rolbypassrls: false,
      },
    ]);
  });

  it('enables RLS and FORCE RLS on all 11 tenant-scoped tables', async () => {
    const { rows } = await adminPool.query(
      `
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = ANY($1::text[])
      ORDER BY c.relname;
      `,
      [TENANT_SCOPED_TABLES],
    );

    expect(rows).toHaveLength(11);
    for (const row of rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it('returns 0 rows under app_runtime when app.current_tenant_id is unset', async () => {
    const { rows } = await runtimePool.query(
      `SELECT count(*)::int AS count FROM public.customers;`,
    );
    expect(rows[0].count).toBe(0);
  });

  it('returns only matching tenant rows when app.current_tenant_id is set', async () => {
    const client = await runtimePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true);`,
        [TENANT_A],
      );
      const { rows } = await client.query(
        `SELECT id, tenant_id FROM public.customers;`,
      );
      await client.query('COMMIT');

      expect(rows).toEqual([{ id: CUSTOMER_A, tenant_id: TENANT_A }]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  });

  it('blocks cross-tenant INSERT via WITH CHECK', async () => {
    const client = await runtimePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true);`,
        [TENANT_A],
      );

      await expect(
        client.query(
          `
          INSERT INTO public.customers (id, tenant_id, full_name)
          VALUES ($1, $2, 'Leak Attempt');
          `,
          [LEAK_CUSTOMER, TENANT_B],
        ),
      ).rejects.toThrow();

      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('hardens all 3 SECURITY DEFINER lookup functions', async () => {
    const { rows } = await adminPool.query(
      `
      SELECT
        p.proname,
        p.prosecdef AS security_definer,
        has_function_privilege('app_runtime', p.oid, 'EXECUTE') AS runtime_exec,
        has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = ANY($1::text[])
      ORDER BY p.proname;
      `,
      [LOOKUP_FUNCTIONS],
    );

    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.security_definer).toBe(true);
      expect(row.runtime_exec).toBe(true);
      expect(row.public_exec).toBe(false);
    }
  });

  it('executes all 3 lookup functions under app_runtime', async () => {
    const channelRes = await runtimePool.query(
      `SELECT * FROM public.resolve_channel_tenant('whatsapp', $1);`,
      [CHANNEL_EXTERNAL_ID],
    );
    expect(channelRes.rows).toEqual([
      {
        tenant_id: TENANT_A,
        credentials_encrypted: 'test-encrypted-creds',
      },
    ]);

    const watchRes = await runtimePool.query(
      `SELECT * FROM public.resolve_calendar_watch_tenant($1);`,
      [WATCH_CHANNEL_ID],
    );
    expect(watchRes.rows).toEqual([
      {
        tenant_id: TENANT_A,
        calendar_connection_id: CAL_CONN_A,
      },
    ]);

    const memberRes = await runtimePool.query(
      `SELECT * FROM public.resolve_member_by_email($1);`,
      [MEMBER_EMAIL_A.toUpperCase()],
    );
    expect(memberRes.rows).toEqual([
      {
        member_id: MEMBER_A,
        tenant_id: TENANT_A,
        password_hash: 'test-password-hash',
        full_name: 'Owner A',
        role: 'owner',
      },
    ]);
  });
});