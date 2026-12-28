import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, lt } from 'drizzle-orm';
import { DatabaseService } from './database.service';
import {
  bookings,
  type BookingRow,
  type BookingStatus,
  type NewBookingRow,
} from './schema';

export type UpdateBookingInput = Partial<
  Omit<NewBookingRow, 'id' | 'tenantId' | 'createdAt'>
>;

const ACTIVE_CONFLICT_STATUSES: BookingStatus[] = ['pending', 'confirmed'];

/**
 * Repository for the RLS-enabled `bookings` table.
 * All queries execute inside `withTenant()` with explicit `tenant_id` filters.
 */
@Injectable()
export class BookingsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findById(tenantId: string, id: string): Promise<BookingRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, id)))
        .limit(1);
      return row;
    });
  }

  async findByExternalEventId(
    tenantId: string,
    externalEventId: string,
  ): Promise<BookingRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.tenantId, tenantId),
            eq(bookings.externalEventId, externalEventId),
          ),
        )
        .limit(1);
      return row;
    });
  }

  async listOverlapping(
    tenantId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<BookingRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.tenantId, tenantId),
            lt(bookings.startsAt, endsAt),
            gt(bookings.endsAt, startsAt),
          ),
        )
        .orderBy(asc(bookings.startsAt));
    });
  }

  async listActiveOverlapping(
    tenantId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<BookingRow[]> {
    const rows = await this.listOverlapping(tenantId, startsAt, endsAt);
    return rows.filter((row) => ACTIVE_CONFLICT_STATUSES.includes(row.status));
  }

  async listByCustomer(tenantId: string, customerId: string): Promise<BookingRow[]> {
    return this.database.withTenant(tenantId, async (tx) => {
      return tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.tenantId, tenantId),
            eq(bookings.customerId, customerId),
          ),
        )
        .orderBy(asc(bookings.startsAt));
    });
  }

  async create(input: NewBookingRow): Promise<BookingRow> {
    return this.database.withTenant(input.tenantId, async (tx) => {
      const [created] = await tx.insert(bookings).values(input).returning();
      if (!created) {
        throw new Error('Failed to create booking row');
      }
      return created;
    });
  }

  async update(
    tenantId: string,
    id: string,
    patch: UpdateBookingInput,
  ): Promise<BookingRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(bookings)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, id)))
        .returning();
      return updated;
    });
  }

  async updateStatus(
    tenantId: string,
    id: string,
    status: BookingStatus,
    cancelledAt: Date | null = status === 'cancelled' ? new Date() : null,
  ): Promise<BookingRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(bookings)
        .set({
          status,
          cancelledAt,
          updatedAt: new Date(),
        })
        .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, id)))
        .returning();
      return updated;
    });
  }

  async linkExternalEvent(
    tenantId: string,
    id: string,
    calendarConnectionId: string | null,
    externalCalendarId: string,
    externalEventId: string,
  ): Promise<BookingRow | undefined> {
    return this.database.withTenant(tenantId, async (tx) => {
      const [updated] = await tx
        .update(bookings)
        .set({
          calendarConnectionId,
          externalCalendarId,
          externalEventId,
          updatedAt: new Date(),
        })
        .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, id)))
        .returning();
      return updated;
    });
  }
}
