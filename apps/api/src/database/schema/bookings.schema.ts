import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { catalogItems } from './catalog-items.schema';
import { conversations } from './conversations.schema';
import { customers } from './customers.schema';
import { tenantCalendarConnections } from './tenant-calendar-connections.schema';
import { tenants } from './tenants.schema';

export const bookingStatusEnum = pgEnum('booking_status', [
  'pending',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
]);

export type BookingStatus = (typeof bookingStatusEnum.enumValues)[number];

/**
 * RLS-enabled tenant-scoped table storing confirmed/pending appointments
 * and linking them to optional external calendar connections and events.
 */
export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    catalogItemId: uuid('catalog_item_id').references(() => catalogItems.id, {
      onDelete: 'set null',
    }),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    calendarConnectionId: uuid('calendar_connection_id').references(
      () => tenantCalendarConnections.id,
      { onDelete: 'set null' },
    ),
    status: bookingStatusEnum('status').default('confirmed').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    timezone: text('timezone').default('Africa/Johannesburg').notNull(),
    externalCalendarId: text('external_calendar_id'),
    externalEventId: text('external_event_id'),
    notes: text('notes'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('bookings_tenant_starts_idx').on(table.tenantId, table.startsAt),
    index('bookings_tenant_status_starts_idx').on(
      table.tenantId,
      table.status,
      table.startsAt,
    ),
    index('bookings_tenant_customer_idx').on(table.tenantId, table.customerId),
    index('bookings_tenant_external_event_idx').on(
      table.tenantId,
      table.externalEventId,
    ),
  ],
);

export type BookingRow = typeof bookings.$inferSelect;
export type NewBookingRow = typeof bookings.$inferInsert;
