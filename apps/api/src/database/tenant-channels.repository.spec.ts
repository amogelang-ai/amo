import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { DatabaseService } from './database.service';
import { tenantChannels, type NewTenantChannelRow, type TenantChannelRow } from './schema';
import { TenantChannelsRepository } from './tenant-channels.repository';

const pgDialect = new PgDialect();

function createSelectTx(rows: TenantChannelRow[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const limit = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return Object.assign(Promise.resolve(rows), { limit });
  });
  const from = jest.fn(() => ({ where }));
  const select = jest.fn(() => ({ from }));

  return { tx: { select }, from, limit, capturedConditions };
}

function createInsertTx(rows: TenantChannelRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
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

describe('TenantChannelsRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const channelRow: TenantChannelRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    channelType: 'whatsapp',
    externalId: '123456789012345',
    credentialsEncrypted: 'enc:v1:iv:tag:ciphertext',
    isActive: true,
    createdAt: new Date('2026-12-27T10:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: TenantChannelsRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new TenantChannelsRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes the query with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([channelRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, channelRow.id);

      expect(result).toEqual(channelRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantChannels);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, channelRow.id]);
    });

    it('returns undefined when no channel matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, channelRow.id);

      expect(result).toBeUndefined();
    });
  });

  describe('findByTypeAndExternalId', () => {
    it('scopes the query and matches channelType and externalId verbatim', async () => {
      const externalId = '  WidgetKey_AbC123  ';
      const webChannelRow: TenantChannelRow = {
        ...channelRow,
        channelType: 'web',
        externalId,
      };
      const fake = createSelectTx([webChannelRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findByTypeAndExternalId(tenantId, 'web', externalId);

      expect(result).toEqual(webChannelRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantChannels);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"channel_type"');
      expect(query.sql).toContain('"external_id"');
      expect(query.params).toEqual([tenantId, 'web', externalId]);
    });

    it('returns undefined when no channel matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findByTypeAndExternalId(tenantId, 'whatsapp', 'missing');

      expect(result).toBeUndefined();
    });
  });

  describe('listByTenant', () => {
    it('returns all channel rows for the tenant inside withTenant', async () => {
      const fake = createSelectTx([channelRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByTenant(tenantId);

      expect(result).toEqual([channelRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantChannels);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewTenantChannelRow = {
      tenantId,
      channelType: 'web',
      externalId: '  WidgetKey_AbC123  ',
      credentialsEncrypted: 'enc:v1:iv:tag:ciphertext',
    };

    it('inserts input verbatim inside withTenant and returns the created row', async () => {
      const createdRow: TenantChannelRow = {
        ...channelRow,
        channelType: 'web',
        externalId: input.externalId,
      };
      const fake = createInsertTx([createdRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(createdRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(tenantChannels);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create tenant channel row',
      );
    });
  });
});
