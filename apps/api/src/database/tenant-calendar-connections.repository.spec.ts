import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { DatabaseService } from './database.service';
import {
  tenantCalendarConnections,
  type NewTenantCalendarConnectionRow,
  type TenantCalendarConnectionRow,
} from './schema';
import { TenantCalendarConnectionsRepository } from './tenant-calendar-connections.repository';

const pgDialect = new PgDialect();

function createSelectTx(rows: TenantCalendarConnectionRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const limit = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { limit };
  });
  const from = jest.fn(() => ({ where }));
  const select = jest.fn(() => ({ from }));

  return { tx: { select }, from, limit, capturedConditions };
}

function createInsertTx(rows: TenantCalendarConnectionRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createUpdateTx(rows: TenantCalendarConnectionRow[]) {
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

describe('TenantCalendarConnectionsRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const row: TenantCalendarConnectionRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    provider: 'google_calendar',
    calendarId: 'primary',
    accessTokenEncrypted: 'enc:access',
    refreshTokenEncrypted: 'enc:refresh',
    tokenExpiresAt: new Date('2026-12-28T06:00:00.000Z'),
    watchChannelId: 'chan-123',
    watchResourceId: 'res-456',
    watchToken: 'verify-token',
    watchExpiration: new Date('2027-01-04T06:00:00.000Z'),
    syncToken: 'sync-tok-1',
    isActive: true,
    createdAt: new Date('2026-12-28T05:00:00.000Z'),
    updatedAt: new Date('2026-12-28T05:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: TenantCalendarConnectionsRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new TenantCalendarConnectionsRepository(database);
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

  describe('findActiveByTenant', () => {
    it('filters by tenantId, provider, and isActive = true inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findActiveByTenant(tenantId, 'google_calendar');

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"provider"');
      expect(query.sql).toContain('"is_active"');
      expect(query.params).toEqual([tenantId, 'google_calendar', true]);
    });
  });

  describe('create', () => {
    const input: NewTenantCalendarConnectionRow = {
      tenantId,
      accessTokenEncrypted: 'enc:access',
      refreshTokenEncrypted: 'enc:refresh',
    };

    it('inserts inside withTenant and returns created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(tenantCalendarConnections);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create tenant calendar connection row',
      );
    });
  });

  describe('updateTokens', () => {
    it('updates encrypted tokens and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, accessTokenEncrypted: 'enc:access-2' };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateTokens(tenantId, row.id, {
        accessTokenEncrypted: 'enc:access-2',
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          accessTokenEncrypted: 'enc:access-2',
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('updateWatchChannel', () => {
    it('updates watch channel metadata inside withTenant', async () => {
      const nextExp = new Date('2027-01-11T06:00:00.000Z');
      const updated = { ...row, watchChannelId: 'chan-999', watchExpiration: nextExp };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateWatchChannel(tenantId, row.id, {
        watchChannelId: 'chan-999',
        watchResourceId: 'res-999',
        watchExpiration: nextExp,
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          watchChannelId: 'chan-999',
          watchResourceId: 'res-999',
          watchExpiration: nextExp,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('updateSyncState', () => {
    it('updates syncToken inside withTenant', async () => {
      const updated = { ...row, syncToken: 'sync-tok-2' };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateSyncState(tenantId, row.id, {
        syncToken: 'sync-tok-2',
      });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          syncToken: 'sync-tok-2',
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('deactivate', () => {
    it('marks inactive and clears watch fields inside withTenant', async () => {
      const deactivated = {
        ...row,
        isActive: false,
        watchChannelId: null,
        watchResourceId: null,
        watchToken: null,
        watchExpiration: null,
      };
      const fake = createUpdateTx([deactivated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.deactivate(tenantId, row.id);

      expect(result).toEqual(deactivated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: false,
          watchChannelId: null,
          watchResourceId: null,
          watchToken: null,
          watchExpiration: null,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });
});
