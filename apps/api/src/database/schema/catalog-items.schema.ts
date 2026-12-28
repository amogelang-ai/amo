import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.schema';

export const catalogItemKindEnum = pgEnum('catalog_item_kind', [
  'service',
  'product',
]);

export type CatalogItemKind = (typeof catalogItemKindEnum.enumValues)[number];

/**
 * RLS-enabled tenant-scoped table storing structured offerings (services,
 * products, and FAQ references) with JSONB attributes for deterministic
 * tool queries.
 */
export const catalogItems = pgTable(
  'catalog_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    kind: catalogItemKindEnum('kind').default('service').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    durationMinutes: integer('duration_minutes'),
    priceCents: integer('price_cents'),
    currency: text('currency').default('ZAR').notNull(),
    attributes: jsonb('attributes').$type<Record<string, unknown>>().default({}).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('catalog_items_tenant_active_idx').on(table.tenantId, table.isActive),
    index('catalog_items_tenant_name_idx').on(table.tenantId, table.name),
  ],
);

export type CatalogItemRow = typeof catalogItems.$inferSelect;
export type NewCatalogItemRow = typeof catalogItems.$inferInsert;
