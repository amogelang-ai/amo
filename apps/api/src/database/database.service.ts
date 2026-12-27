import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { z } from 'zod';
import type { Env } from '../config/env.schema';
import * as schema from './schema';

export type AppDatabase = NodePgDatabase<typeof schema>;
export type TenantTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

const tenantIdSchema = z.string().uuid();

/**
 * Manages the PostgreSQL connection pool, Drizzle instance, and tenant-scoped RLS transactions.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly pool: Pool;
  readonly db: AppDatabase;

  constructor(@Inject(ConfigService) configService: ConfigService<Env, true>) {
    const databaseUrl = configService.get('DATABASE_URL', { infer: true });
    this.pool = new Pool({ connectionString: databaseUrl });
    this.db = drizzle(this.pool, { schema });
  }

  /**
   * Executes database work inside a transaction with `app.current_tenant_id` set transaction-locally
   * so PostgreSQL RLS policies isolate every query without leaking across pooled connections.
   */
  async withTenant<T>(tenantId: string, fn: (tx: TenantTransaction) => Promise<T>): Promise<T> {
    const parsedTenantId = tenantIdSchema.safeParse(tenantId);
    if (!parsedTenantId.success) {
      throw new Error(`Invalid tenantId for RLS transaction: "${tenantId}"`);
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_tenant_id', ${parsedTenantId.data}, true)`,
      );
      return fn(tx);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
