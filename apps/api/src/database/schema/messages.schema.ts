import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { conversations } from './conversations.schema';
import { customerIdentities } from './customer-identities.schema';
import { tenants } from './tenants.schema';

export const messageDirectionEnum = pgEnum('message_direction', [
  'inbound',
  'outbound',
]);

export const messageSenderTypeEnum = pgEnum('message_sender_type', [
  'customer',
  'ai',
  'human',
  'system',
]);

export type MessageDirection = (typeof messageDirectionEnum.enumValues)[number];
export type MessageSenderType = (typeof messageSenderTypeEnum.enumValues)[number];

/**
 * RLS-enabled tenant-scoped table storing messages inside a conversation thread.
 * Supports inbound/outbound tracking, sender attribution (`customer`, `ai`,
 * `human`, `system`), provider message IDs, and JSONB metadata.
 */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    customerIdentityId: uuid('customer_identity_id').references(
      () => customerIdentities.id,
      { onDelete: 'set null' },
    ),
    direction: messageDirectionEnum('direction').notNull(),
    senderType: messageSenderTypeEnum('sender_type').notNull(),
    content: text('content').notNull(),
    externalMessageId: text('external_message_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('messages_tenant_conversation_created_idx').on(
      table.tenantId,
      table.conversationId,
      table.createdAt,
    ),
    index('messages_tenant_external_id_idx').on(
      table.tenantId,
      table.externalMessageId,
    ),
  ],
);

export type MessageRow = typeof messages.$inferSelect;
export type NewMessageRow = typeof messages.$inferInsert;
