import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  tenantChannels,
  type ChannelType,
  type NewTenantChannelRow,
  type TenantChannelRow,
} from './schema';

/**
 * Repository for the RLS-enabled `tenant_channels` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 * Inbound webhook lookup before `tenantId` is known uses `resolve_channel_tenant()`.
 */
@Injectable()
export class TenantChannelsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<TenantChannelRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [channel] = await tx
        .select()
        .from(tenantChannels)
        .where(and(eq(tenantChannels.tenantId, tenantId), eq(tenantChannels.id, id)))
        .limit(1);
      return channel;
    });
  }

  async findByTypeAndExternalId(
    tenantId: string,
    channelType: ChannelType,
    externalId: string,
  ): Promise<TenantChannelRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [channel] = await tx
        .select()
        .from(tenantChannels)
        .where(
          and(
            eq(tenantChannels.tenantId, tenantId),
            eq(tenantChannels.channelType, channelType),
            eq(tenantChannels.externalId, externalId),
          ),
        )
        .limit(1);
      return channel;
    });
  }

  async listByTenant(tenantId: string): Promise<TenantChannelRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx.select().from(tenantChannels).where(eq(tenantChannels.tenantId, tenantId));
    });
  }

  async create(input: NewTenantChannelRow): Promise<TenantChannelRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(tenantChannels).values(input).returning();
      if (!created) {
        throw new Error('Failed to create tenant channel row');
      }
      return created;
    });
  }
}
