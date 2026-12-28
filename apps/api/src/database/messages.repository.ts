import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import { messages, type MessageRow, type NewMessageRow } from './schema';

/**
 * Repository for the RLS-enabled `messages` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class MessagesRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<MessageRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.tenantId, tenantId), eq(messages.id, id)))
        .limit(1);
      return row;
    });
  }

  async findByExternalId(
    tenantId: string,
    externalMessageId: string,
  ): Promise<MessageRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.tenantId, tenantId),
            eq(messages.externalMessageId, externalMessageId),
          ),
        )
        .limit(1);
      return row;
    });
  }

  async listByConversation(tenantId: string, conversationId: string): Promise<MessageRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(messages)
        .where(
          and(eq(messages.tenantId, tenantId), eq(messages.conversationId, conversationId)),
        )
        .orderBy(asc(messages.createdAt));
    });
  }

  async create(input: NewMessageRow): Promise<MessageRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(messages).values(input).returning();
      if (!created) {
        throw new Error('Failed to create message row');
      }
      return created;
    });
  }

  async deleteByConversationId(tenantId: string, conversationId: string): Promise<number> {
    return this.database.withTenant(tenantId, async (tx) => {
      const deleted = await tx
        .delete(messages)
        .where(
          and(eq(messages.tenantId, tenantId), eq(messages.conversationId, conversationId)),
        )
        .returning({ id: messages.id });
      return deleted.length;
    });
  }
}
