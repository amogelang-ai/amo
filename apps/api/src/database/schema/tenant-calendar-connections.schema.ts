import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.schema';

export const calendarProviderEnum = pgEnum('calendar_provider', [
  'google_calendar',
]);

export type CalendarProvider = (typeof calendarProviderEnum.enumValues)[number];

/**
 * RLS-enabled tenant-scoped table storing external calendar connections,
 * encrypted OAuth tokens, incremental sync tokens, and Google Calendar
 * `events.watch` channel metadata.
 */
export const tenantCalendarConnections = pgTable(
  'tenant_calendar_connections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    provider: calendarProviderEnum('provider').default('google_calendar').notNull(),
    calendarId: text('calendar_id').default('primary').notNull(),
    accessTokenEncrypted: text('access_token_encrypted').notNull(),
    refreshTokenEncrypted: text('refresh_token_encrypted').notNull(),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    watchChannelId: text('watch_channel_id'),
    watchResourceId: text('watch_resource_id'),
    watchToken: text('watch_token'),
    watchExpiration: timestamp('watch_expiration', { withTimezone: true }),
    syncToken: text('sync_token'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('tenant_calendar_connections_tenant_active_idx').on(
      table.tenantId,
      table.isActive,
    ),
    index('tenant_calendar_connections_watch_expiration_idx').on(
      table.watchExpiration,
    ),
  ],
);

export type TenantCalendarConnectionRow = typeof tenantCalendarConnections.$inferSelect;
export type NewTenantCalendarConnectionRow = typeof tenantCalendarConnections.$inferInsert;
