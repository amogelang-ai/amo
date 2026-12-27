import { jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { z } from 'zod';

export const tenantStatusValues = ['onboarding', 'active', 'paused'] as const;
export const tenantStatusEnum = pgEnum('tenant_status', tenantStatusValues);

export const tenantSettingsSchema = z.object({
  timezone: z.string().min(1),
  personaName: z.string().min(1).default('Amo'),
  aiDisclosureMessage: z.string().min(1),
  optOutKeywords: z.array(z.string().min(1)).default(['STOP']),
  optInKeywords: z.array(z.string().min(1)).default(['START']),
  transcriptRetentionDays: z.number().int().positive().default(90),
  sessionTimeoutMinutesByChannel: z
    .object({
      whatsapp: z.number().int().positive().optional(),
      web: z.number().int().positive().optional(),
      email: z.number().int().positive().optional(),
    })
    .default({ whatsapp: 60 }),
});

export type TenantSettings = z.infer<typeof tenantSettingsSchema>;

/**
 * Global root table (no RLS). Every tenant-scoped table references tenants.id.
 */
export const tenants = pgTable('tenants', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  status: tenantStatusEnum('status').notNull().default('onboarding'),
  settings: jsonb('settings').$type<TenantSettings>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type TenantRow = typeof tenants.$inferSelect;
export type NewTenantRow = typeof tenants.$inferInsert;
