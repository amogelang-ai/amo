import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, ne } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  conversations,
  type ConversationRow,
  type ConversationStatus,
  type NewConversationRow,
} from './schema';

export interface TouchConversationActivityInput {
  lastCustomerMessageAt?: Date | null;
  lastMessageAt?: Date | null;
}

/**
 * Repository for the RLS-enabled `conversations` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class ConversationsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<ConversationRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(conversations)
        .where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, id)))
        .limit(1);
      return row;
    });
  }

  async findOpenByIdentity(
    tenantId: string,
    customerIdentityId: string,
  ): Promise<ConversationRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.tenantId, tenantId),
            eq(conversations.customerIdentityId, customerIdentityId),
            ne(conversations.status, 'closed'),
          ),
        )
        .limit(1);
      return row;
    });
  }

  async listByTenant(tenantId: string): Promise<ConversationRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(conversations)
        .where(eq(conversations.tenantId, tenantId))
        .orderBy(desc(conversations.lastMessageAt));
    });
  }

  async create(input: NewConversationRow): Promise<ConversationRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(conversations).values(input).returning();
      if (!created) {
        throw new Error('Failed to create conversation row');
      }
      return created;
    });
  }

  async updateStatus(
    tenantId: string,
    id: string,
    status: ConversationStatus,
  ): Promise<ConversationRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(conversations)
        .set({ status })
        .where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, id)))
        .returning();
      return updated;
    });
  }

  async touchActivity(
    tenantId: string,
    id: string,
    activity: TouchConversationActivityInput,
  ): Promise<ConversationRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const patch: Partial<typeof conversations.$inferInsert> = {};
      if (activity.lastCustomerMessageAt !== undefined) {
        patch.lastCustomerMessageAt = activity.lastCustomerMessageAt;
      }
      if (activity.lastMessageAt !== undefined) {
        patch.lastMessageAt = activity.lastMessageAt;
      }

      const [updated] = await tx
        .update(conversations)
        .set(patch)
        .where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, id)))
        .returning();
      return updated;
    });
  }
}
