import {
  boolean,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.schema';

export const channelTypeValues = ['whatsapp', 'web', 'email'] as const;
export const channelTypeEnum = pgEnum('channel_type', channelTypeValues);
export type ChannelType = (typeof channelTypeValues)[number];

/**
 * RLS-enabled tenant-scoped table mapping external channel IDs (e.g. Meta phone_number_id
 * or widget key) to tenants. Inbound webhooks resolve tenant_id via resolve_channel_tenant().
 */
export const tenantChannels = pgTable(
  'tenant_channels',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    channelType: channelTypeEnum('channel_type').notNull(),
    externalId: text('external_id').notNull(),
    credentialsEncrypted: text('credentials_encrypted').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tenant_channels_type_external_uidx').on(
      table.channelType,
      table.externalId,
    ),
  ],
);

export type TenantChannelRow = typeof tenantChannels.$inferSelect;
export type NewTenantChannelRow = typeof tenantChannels.$inferInsert;
