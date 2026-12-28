import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { customers } from './customers.schema';
import { channelTypeEnum } from './tenant-channels.schema';
import { tenants } from './tenants.schema';

/**
 * RLS-enabled tenant-scoped table mapping channel handles (e.g. E.164 phone,
 * WhatsApp BSUID, email) to a `customers` profile. Kept separate from `customers`
 * so profiles can stay independent or be linked later without schema changes.
 */
export const customerIdentities = pgTable(
  'customer_identities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    channelType: channelTypeEnum('channel_type').notNull(),
    externalIdentifier: text('external_identifier').notNull(),
    optedOutAt: timestamp('opted_out_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('customer_identities_tenant_channel_uidx').on(
      table.tenantId,
      table.channelType,
      table.externalIdentifier,
    ),
    index('customer_identities_customer_idx').on(table.customerId),
  ],
);

export type CustomerIdentityRow = typeof customerIdentities.$inferSelect;
export type NewCustomerIdentityRow = typeof customerIdentities.$inferInsert;
