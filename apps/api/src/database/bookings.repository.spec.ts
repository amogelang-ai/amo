import { BookingsRepository } from './bookings.repository';
import {
  bookings,
  type BookingRow,
  type NewBookingRow,
} from './schema';
import {
  compileSqlCondition,
  createInsertTx,
  createRepositoryHarness,
  createSelectTx,
  createUpdateTx,
  mockWithTenant,
  TEST_IDS,
} from './test-helpers/repository-test.helpers';

describe('BookingsRepository', () => {
  const tenantId = TEST_IDS.tenant;
  const customerId = TEST_IDS.customer;
  const connectionId = TEST_IDS.connection;
  const row: BookingRow = {
    id: TEST_IDS.row,
    tenantId,
    customerId,
    catalogItemId: null,
    conversationId: null,
    calendarConnectionId: connectionId,
    status: 'confirmed',
    startsAt: new Date('2026-12-29T08:00:00.000Z'),
    endsAt: new Date('2026-12-29T09:00:00.000Z'),
    timezone: 'Africa/Johannesburg',
    externalCalendarId: 'primary',
    externalEventId: 'cal-evt-1',
    notes: null,
    cancelledAt: null,
    createdAt: new Date('2026-12-28T05:00:00.000Z'),
    updatedAt: new Date('2026-12-28T05:00:00.000Z'),
  };

  let harness: ReturnType<typeof createRepositoryHarness<BookingsRepository>>;

  beforeEach(() => {
    harness = createRepositoryHarness((db) => new BookingsRepository(db));
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findById(tenantId, row.id);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, row.id]);
    });
  });

  describe('findByExternalEventId', () => {
    it('filters by tenantId and externalEventId inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.findByExternalEventId(
        tenantId,
        'cal-evt-1',
      );

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"external_event_id"');
      expect(query.params).toEqual([tenantId, 'cal-evt-1']);
    });
  });

  describe('listOverlapping', () => {
    it('checks half-open interval overlap inside withTenant', async () => {
      const startsAt = new Date('2026-12-29T08:30:00.000Z');
      const endsAt = new Date('2026-12-29T09:30:00.000Z');
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listOverlapping(
        tenantId,
        startsAt,
        endsAt,
      );

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"starts_at" <');
      expect(query.sql).toContain('"ends_at" >');
      expect(query.params).toEqual([
        tenantId,
        endsAt.toISOString(),
        startsAt.toISOString(),
      ]);
    });
  });

  describe('listActiveOverlapping', () => {
    it('filters out cancelled, completed, and no_show rows', async () => {
      const cancelled = {
        ...row,
        id: TEST_IDS.rowAltA,
        status: 'cancelled' as const,
      };
      const pending = {
        ...row,
        id: TEST_IDS.rowAltB,
        status: 'pending' as const,
      };
      const fake = createSelectTx([row, cancelled, pending]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listActiveOverlapping(
        tenantId,
        row.startsAt,
        row.endsAt,
      );

      expect(result).toEqual([row, pending]);
    });
  });

  describe('listByCustomer', () => {
    it('lists customer bookings ordered by startsAt inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.listByCustomer(tenantId, customerId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);

      const query = compileSqlCondition(fake.capturedConditions[0]);
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_id"');
      expect(query.params).toEqual([tenantId, customerId]);
    });
  });

  describe('create', () => {
    const input: NewBookingRow = {
      tenantId,
      customerId,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
    };

    it('inserts inside withTenant and returns created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(bookings);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(harness.database, tenantId, fake.tx);

      await expect(harness.repository.create(input)).rejects.toThrow(
        'Failed to create booking row',
      );
    });
  });

  describe('update', () => {
    it('updates booking fields and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, notes: 'Window seat' };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.update(tenantId, row.id, {
        notes: 'Window seat',
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          notes: 'Window seat',
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('updateStatus', () => {
    it('sets cancelledAt when transitioning to cancelled', async () => {
      const cancelledAt = new Date('2026-12-28T06:00:00.000Z');
      const updated = { ...row, status: 'cancelled' as const, cancelledAt };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.updateStatus(
        tenantId,
        row.id,
        'cancelled',
        cancelledAt,
      );

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'cancelled',
          cancelledAt,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('linkExternalEvent', () => {
    it('stores calendarConnectionId, externalCalendarId, and externalEventId inside withTenant', async () => {
      const updated = {
        ...row,
        calendarConnectionId: connectionId,
        externalCalendarId: 'primary',
        externalEventId: 'cal-evt-2',
      };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(harness.database, tenantId, fake.tx);

      const result = await harness.repository.linkExternalEvent(
        tenantId,
        row.id,
        connectionId,
        'primary',
        'cal-evt-2',
      );

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          calendarConnectionId: connectionId,
          externalCalendarId: 'primary',
          externalEventId: 'cal-evt-2',
          updatedAt: expect.any(Date),
        }),
      );
    });
  });
});
