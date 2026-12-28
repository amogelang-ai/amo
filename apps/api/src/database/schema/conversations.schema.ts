import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { customerIdentities } from './customer-identities.schema';
import { customers } from './customers.schema';
import { channelTypeEnum } from './tenant-channels.schema';
import { tenants } from './tenants.schema';

export const conversationStatusEnum = pgEnum('conversation_status', [
  'ai_active',
  'human_takeover',
  'closed',
]);

export type ConversationStatus = (typeof conversationStatusEnum.enumValues)[number];

/**
 * RLS-enabled tenant-scoped table representing a conversation thread between
 * a customer identity and a tenant. Tracks status (`ai_active`, `human_takeover`,
 * `closed`) and activity timestamps for inbox ordering and Meta's 24h CSW.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    customerIdentityId: uuid('customer_identity_id')
      .notNull()
      .references(() => customerIdentities.id, { onDelete: 'cascade' }),
    channelType: channelTypeEnum('channel_type').notNull(),
    status: conversationStatusEnum('status').default('ai_active').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    lastCustomerMessageAt: timestamp('last_customer_message_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('conversations_tenant_last_message_idx').on(table.tenantId, table.lastMessageAt),
    index('conversations_identity_status_idx').on(
      table.tenantId,
      table.customerIdentityId,
      table.status,
    ),
  ],
);

export type ConversationRow = typeof conversations.$inferSelect;
export type NewConversationRow = typeof conversations.$inferInsert;
