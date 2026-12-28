import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  tenantCalendarConnections,
  type CalendarProvider,
  type NewTenantCalendarConnectionRow,
  type TenantCalendarConnectionRow,
} from './schema';

export interface UpdateCalendarTokensInput {
  accessTokenEncrypted: string;
  refreshTokenEncrypted?: string;
  tokenExpiresAt?: Date | null;
}

export interface UpdateCalendarWatchInput {
  watchChannelId: string | null;
  watchResourceId: string | null;
  watchToken?: string | null;
  watchExpiration: Date | null;
}

export interface UpdateCalendarSyncStateInput {
  syncToken: string | null;
}

/**
 * Repository for the RLS-enabled `tenant_calendar_connections` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class TenantCalendarConnectionsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(
    tenantId: string,
    id: string,
  ): Promise<TenantCalendarConnectionRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(tenantCalendarConnections)
        .where(
          and(
            eq(tenantCalendarConnections.tenantId, tenantId),
            eq(tenantCalendarConnections.id, id),
          ),
        )
        .limit(1);
      return row;
    });
  }

  async findActiveByTenant(
    tenantId: string,
    provider: CalendarProvider = 'google_calendar',
  ): Promise<TenantCalendarConnectionRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(tenantCalendarConnections)
        .where(
          and(
            eq(tenantCalendarConnections.tenantId, tenantId),
            eq(tenantCalendarConnections.provider, provider),
            eq(tenantCalendarConnections.isActive, true),
          ),
        )
        .limit(1);
      return row;
    });
  }

  async create(
    input: NewTenantCalendarConnectionRow,
  ): Promise<TenantCalendarConnectionRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx
        .insert(tenantCalendarConnections)
        .values(input)
        .returning();
      if (!created) {
        throw new Error('Failed to create tenant calendar connection row');
      }
      return created;
    });
  }

  async updateTokens(
    tenantId: string,
    id: string,
    input: UpdateCalendarTokensInput,
  ): Promise<TenantCalendarConnectionRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const patch: Partial<NewTenantCalendarConnectionRow> = {
        accessTokenEncrypted: input.accessTokenEncrypted,
        updatedAt: new Date(),
      };
      if (input.refreshTokenEncrypted !== undefined) {
        patch.refreshTokenEncrypted = input.refreshTokenEncrypted;
      }
      if (input.tokenExpiresAt !== undefined) {
        patch.tokenExpiresAt = input.tokenExpiresAt;
      }

      const [updated] = await tx
        .update(tenantCalendarConnections)
        .set(patch)
        .where(
          and(
            eq(tenantCalendarConnections.tenantId, tenantId),
            eq(tenantCalendarConnections.id, id),
          ),
        )
        .returning();
      return updated;
    });
  }

  async updateWatchChannel(
    tenantId: string,
    id: string,
    input: UpdateCalendarWatchInput,
  ): Promise<TenantCalendarConnectionRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const patch: Partial<NewTenantCalendarConnectionRow> = {
        watchChannelId: input.watchChannelId,
        watchResourceId: input.watchResourceId,
        watchExpiration: input.watchExpiration,
        updatedAt: new Date(),
      };
      if (input.watchToken !== undefined) {
        patch.watchToken = input.watchToken;
      }

      const [updated] = await tx
        .update(tenantCalendarConnections)
        .set(patch)
        .where(
          and(
            eq(tenantCalendarConnections.tenantId, tenantId),
            eq(tenantCalendarConnections.id, id),
          ),
        )
        .returning();
      return updated;
    });
  }

  async updateSyncState(
    tenantId: string,
    id: string,
    input: UpdateCalendarSyncStateInput,
  ): Promise<TenantCalendarConnectionRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(tenantCalendarConnections)
        .set({
          syncToken: input.syncToken,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(tenantCalendarConnections.tenantId, tenantId),
            eq(tenantCalendarConnections.id, id),
          ),
        )
        .returning();
      return updated;
    });
  }

  async deactivate(
    tenantId: string,
    id: string,
  ): Promise<TenantCalendarConnectionRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(tenantCalendarConnections)
        .set({
          isActive: false,
          watchChannelId: null,
          watchResourceId: null,
          watchToken: null,
          watchExpiration: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(tenantCalendarConnections.tenantId, tenantId),
            eq(tenantCalendarConnections.id, id),
          ),
        )
        .returning();
      return updated;
    });
  }
}
