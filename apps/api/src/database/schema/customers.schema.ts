import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.schema';

/**
 * RLS-enabled tenant-scoped table storing platform-agnostic customer records
 * (UI labels can vary per business). Channel handles live in `customer_identities`.
 * `full_name` is nullable so erasure requests can clear PII while preserving bookings
 * (`bookings.customer_id` uses `ON DELETE RESTRICT`).
 */
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    fullName: text('full_name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('customers_tenant_idx').on(table.tenantId)],
);

export type CustomerRow = typeof customers.$inferSelect;
export type NewCustomerRow = typeof customers.$inferInsert;
