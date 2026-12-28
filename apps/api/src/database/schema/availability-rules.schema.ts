import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.schema';

/**
 * RLS-enabled tenant-scoped table storing recurring weekly availability
 * windows (e.g., Monday-Friday 09:00-17:00 in a tenant's IANA timezone).
 * Day-of-week uses 0 (Sunday) through 6 (Saturday).
 */
export const availabilityRules = pgTable(
  'availability_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week').notNull(),
    startMinutes: integer('start_minutes').notNull(),
    endMinutes: integer('end_minutes').notNull(),
    timezone: text('timezone').default('Africa/Johannesburg').notNull(),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('availability_rules_tenant_day_idx').on(table.tenantId, table.dayOfWeek),
    index('availability_rules_tenant_enabled_idx').on(table.tenantId, table.isEnabled),
  ],
);

export type AvailabilityRuleRow = typeof availabilityRules.$inferSelect;
export type NewAvailabilityRuleRow = typeof availabilityRules.$inferInsert;
