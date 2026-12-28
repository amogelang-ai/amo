import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  customerIdentities,
  type ChannelType,
  type CustomerIdentityRow,
  type NewCustomerIdentityRow,
} from './schema';

/**
 * Repository for the RLS-enabled `customer_identities` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class CustomerIdentitiesRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<CustomerIdentityRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [identity] = await tx
        .select()
        .from(customerIdentities)
        .where(and(eq(customerIdentities.tenantId, tenantId), eq(customerIdentities.id, id)))
        .limit(1);
      return identity;
    });
  }

  async findByChannelIdentifier(
    tenantId: string,
    channelType: ChannelType,
    externalIdentifier: string,
  ): Promise<CustomerIdentityRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [identity] = await tx
        .select()
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.tenantId, tenantId),
            eq(customerIdentities.channelType, channelType),
            eq(customerIdentities.externalIdentifier, externalIdentifier),
          ),
        )
        .limit(1);
      return identity;
    });
  }

  async listByCustomer(tenantId: string, customerId: string): Promise<CustomerIdentityRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.tenantId, tenantId),
            eq(customerIdentities.customerId, customerId),
          ),
        );
    });
  }

  async create(input: NewCustomerIdentityRow): Promise<CustomerIdentityRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(customerIdentities).values(input).returning();
      if (!created) {
        throw new Error('Failed to create customer identity row');
      }
      return created;
    });
  }

  async setOptedOutAt(
    tenantId: string,
    id: string,
    optedOutAt: Date | null,
  ): Promise<CustomerIdentityRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(customerIdentities)
        .set({ optedOutAt })
        .where(and(eq(customerIdentities.tenantId, tenantId), eq(customerIdentities.id, id)))
        .returning();
      return updated;
    });
  }

  async deleteByCustomerId(tenantId: string, customerId: string): Promise<number> {
    return this.database.withTenant(tenantId, async (tx) => {
      const deleted = await tx
        .delete(customerIdentities)
        .where(
          and(
            eq(customerIdentities.tenantId, tenantId),
            eq(customerIdentities.customerId, customerId),
          ),
        )
        .returning({ id: customerIdentities.id });
      return deleted.length;
    });
  }
}
