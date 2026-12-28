import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { CustomerIdentitiesRepository } from './customer-identities.repository';
import { DatabaseService } from './database.service';
import {
  customerIdentities,
  type CustomerIdentityRow,
  type NewCustomerIdentityRow,
} from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: CustomerIdentityRow[]) {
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

function createInsertTx(rows: CustomerIdentityRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createUpdateTx(rows: CustomerIdentityRow[]) {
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

function createDeleteTx(rows: { id: string }[]) {
  const capturedConditions: (SQL | undefined)[] = [];
  const returning = jest.fn(async () => rows);
  const where = jest.fn((condition: SQL | undefined) => {
    capturedConditions.push(condition);
    return { returning };
  });
  const del = jest.fn(() => ({ where }));

  return { tx: { delete: del }, delete: del, where, returning, capturedConditions };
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

describe('CustomerIdentitiesRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const customerId = '22222222-3333-4444-8555-666666666666';
  const identityRow: CustomerIdentityRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    customerId,
    channelType: 'whatsapp',
    externalIdentifier: '+27821234567',
    optedOutAt: null,
    createdAt: new Date('2026-12-28T01:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: CustomerIdentitiesRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new CustomerIdentitiesRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([identityRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, identityRow.id);

      expect(result).toEqual(identityRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(customerIdentities);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, identityRow.id]);
    });
  });

  describe('findByChannelIdentifier', () => {
    it('preserves externalIdentifier verbatim and filters by tenantId, channelType, and identifier', async () => {
      const externalIdentifier = '  +27821234567  ';
      const row = { ...identityRow, externalIdentifier };
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findByChannelIdentifier(
        tenantId,
        'whatsapp',
        externalIdentifier,
      );

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"channel_type"');
      expect(query.sql).toContain('"external_identifier"');
      expect(query.params).toEqual([tenantId, 'whatsapp', externalIdentifier]);
    });
  });

  describe('listByCustomer', () => {
    it('returns all identities for the customer without limit(1)', async () => {
      const fake = createSelectTx([identityRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByCustomer(tenantId, customerId);

      expect(result).toEqual([identityRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_id"');
      expect(query.params).toEqual([tenantId, customerId]);
    });
  });

  describe('create', () => {
    const input: NewCustomerIdentityRow = {
      tenantId,
      customerId,
      channelType: 'whatsapp',
      externalIdentifier: '+27821234567',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([identityRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(identityRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(customerIdentities);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create customer identity row',
      );
    });
  });

  describe('setOptedOutAt', () => {
    it('updates optedOutAt inside withTenant', async () => {
      const optedOutAt = new Date('2026-12-28T02:00:00.000Z');
      const updatedRow = { ...identityRow, optedOutAt };
      const fake = createUpdateTx([updatedRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.setOptedOutAt(tenantId, identityRow.id, optedOutAt);

      expect(result).toEqual(updatedRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith({ optedOutAt });

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, identityRow.id]);
    });
  });

  describe('deleteByCustomerId', () => {
    it('deletes matching identities inside withTenant and returns count', async () => {
      const fake = createDeleteTx([{ id: identityRow.id }]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const count = await repository.deleteByCustomerId(tenantId, customerId);

      expect(count).toBe(1);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.delete).toHaveBeenCalledWith(customerIdentities);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"customer_id"');
      expect(query.params).toEqual([tenantId, customerId]);
    });
  });
});
