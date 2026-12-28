import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { BookingsRepository } from './bookings.repository';
import { DatabaseService } from './database.service';
import {
  bookings,
  type BookingRow,
  type NewBookingRow,
} from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: BookingRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const limit = jest.fn(async () => rows);
  const orderBy = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return Object.assign(Promise.resolve(rows), { limit, orderBy });
  });
  const from = jest.fn(() => ({ where }));
  const select = jest.fn(() => ({ from }));

  return { tx: { select }, from, limit, orderBy, capturedConditions };
}

function createInsertTx(rows: BookingRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createUpdateTx(rows: BookingRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const set = jest.fn(() => ({ where }));
  const update = jest.fn(() => ({ set }));

  return { tx: { update }, update, set, where, returning, capturedConditions };
}

function getRequiredCondition(condition: SQL | undefined): SQL {
  if (!condition) {
    throw new Error('Expected WHERE condition to be passed');
  }
  return condition;
}

function mockWithTenant(database: DatabaseService, expectedTenantId: string, tx: unknown) {
  return jest.spyOn(database, 'withTenant').mockImplementation((scopedTenantId, fn) => {
    expect(scopedTenantId).toBe(expectedTenantId);
    return fn(tx as never);
  });
}

describe('BookingsRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const customerId = '22222222-3333-4444-8555-666666666666';
  const connectionId = '33333333-4444-4555-8666-777777777777';
  const row: BookingRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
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

  let database: DatabaseService;
  let repository: BookingsRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new BookingsRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, row.id);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, row.id]);
    });
  });

  describe('findByExternalEventId', () => {
    it('filters by tenantId and externalEventId inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findByExternalEventId(tenantId, 'cal-evt-1');

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listOverlapping(tenantId, startsAt, endsAt);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"starts_at" <');
      expect(query.sql).toContain('"ends_at" >');
      expect(query.params).toEqual([tenantId, endsAt.toISOString(), startsAt.toISOString(),]);
    });
  });

  describe('listActiveOverlapping', () => {
    it('filters out cancelled, completed, and no_show rows', async () => {
      const cancelled = {
        ...row,
        id: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        status: 'cancelled' as const,
      };
      const pending = {
        ...row,
        id: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        status: 'pending' as const,
      };
      const fake = createSelectTx([row, cancelled, pending]);
      mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listActiveOverlapping(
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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByCustomer(tenantId, customerId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(bookings);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create booking row',
      );
    });
  });

  describe('update', () => {
    it('updates booking fields and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, notes: 'Window seat' };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.update(tenantId, row.id, { notes: 'Window seat' });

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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateStatus(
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
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.linkExternalEvent(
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
