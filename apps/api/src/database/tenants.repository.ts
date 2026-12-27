import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import { tenants, type NewTenantRow, type TenantRow } from './schema';

/**
 * Repository for the global `tenants` root table (unscoped by RLS).
 */
@Injectable()
export class TenantsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(id: string): Promise<TenantRow | undefined> {
    const [tenant] = await this.database.db
      .select()
      .from(tenants)
      .where(eq(tenants.id, id))
      .limit(1);
    return tenant;
  }

  async findBySlug(slug: string): Promise<TenantRow | undefined> {
    const [tenant] = await this.database.db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);
    return tenant;
  }

  async create(input: NewTenantRow): Promise<TenantRow> {
    const [created] = await this.database.db.insert(tenants).values(input).returning();
    if (!created) {
      throw new Error('Failed to create tenant row');
    }
    return created;
  }
}
