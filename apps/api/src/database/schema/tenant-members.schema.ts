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

export const memberRoleValues = ['owner', 'admin', 'staff'] as const;
export const memberRoleEnum = pgEnum('member_role', memberRoleValues);

/**
 * RLS-enabled tenant-scoped table for admin portal users.
 * Pre-tenant login looks up rows via resolve_member_by_email().
 */
export const tenantMembers = pgTable(
  'tenant_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: text('full_name'),
    role: memberRoleEnum('role').notNull().default('owner'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('tenant_members_tenant_email_uidx').on(table.tenantId, table.email)],
);

export type TenantMemberRow = typeof tenantMembers.$inferSelect;
export type NewTenantMemberRow = typeof tenantMembers.$inferInsert;
