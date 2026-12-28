import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import { customers, type CustomerRow, type NewCustomerRow } from './schema';

/**
 * Repository for the RLS-enabled `customers` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class CustomersRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<CustomerRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [customer] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.tenantId, tenantId), eq(customers.id, id)))
        .limit(1);
      return customer;
    });
  }

  async listByTenant(tenantId: string): Promise<CustomerRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx.select().from(customers).where(eq(customers.tenantId, tenantId));
    });
  }

  async create(input: NewCustomerRow): Promise<CustomerRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(customers).values(input).returning();
      if (!created) {
        throw new Error('Failed to create customer row');
      }
      return created;
    });
  }

  async updateFullName(
    tenantId: string,
    id: string,
    fullName: string | null,
  ): Promise<CustomerRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(customers)
        .set({ fullName })
        .where(and(eq(customers.tenantId, tenantId), eq(customers.id, id)))
        .returning();
      return updated;
    });
  }
}
