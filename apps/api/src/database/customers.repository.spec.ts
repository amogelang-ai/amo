import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { CustomersRepository } from './customers.repository';
import { DatabaseService } from './database.service';
import { customers, type CustomerRow, type NewCustomerRow } from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: CustomerRow[]) {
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

function createInsertTx(rows: CustomerRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createUpdateTx(rows: CustomerRow[]) {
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

describe('CustomersRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const customerRow: CustomerRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    fullName: 'Lerato Mokoena',
    createdAt: new Date('2026-12-28T00:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: CustomersRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new CustomersRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes the query with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([customerRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, customerRow.id);

      expect(result).toEqual(customerRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(customers);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, customerRow.id]);
    });

    it('returns undefined when no customer matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, customerRow.id);

      expect(result).toBeUndefined();
    });
  });

  describe('listByTenant', () => {
    it('returns all customer rows for the tenant inside withTenant', async () => {
      const fake = createSelectTx([customerRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByTenant(tenantId);

      expect(result).toEqual([customerRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(customers);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewCustomerRow = {
      tenantId,
      fullName: 'Lerato Mokoena',
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([customerRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(customerRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(customers);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow('Failed to create customer row');
    });
  });

  describe('updateFullName', () => {
    it('updates fullName to null inside withTenant for erasure requests', async () => {
      const erasedRow: CustomerRow = { ...customerRow, fullName: null };
      const fake = createUpdateTx([erasedRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateFullName(tenantId, customerRow.id, null);

      expect(result).toEqual(erasedRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.update).toHaveBeenCalledWith(customers);
      expect(fake.set).toHaveBeenCalledWith({ fullName: null });
      expect(fake.returning).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, customerRow.id]);
    });

    it('returns undefined when no customer matches', async () => {
      const fake = createUpdateTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.updateFullName(tenantId, customerRow.id, 'New Name');

      expect(result).toBeUndefined();
    });
  });
});
