import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { CatalogItemsRepository } from './catalog-items.repository';
import { DatabaseService } from './database.service';
import {
  catalogItems,
  type CatalogItemRow,
  type NewCatalogItemRow,
} from './schema';

const pgDialect = new PgDialect();

function createSelectTx(rows: CatalogItemRow[]) {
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

function createInsertTx(rows: CatalogItemRow[]) {
  const returning = jest.fn(async () => rows);
  const values = jest.fn(() => ({ returning }));
  const insert = jest.fn(() => ({ values }));

  return { tx: { insert }, insert, values, returning };
}

function createUpdateTx(rows: CatalogItemRow[]) {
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

describe('CatalogItemsRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const row: CatalogItemRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    kind: 'service',
    name: 'Haircut & Beard Trim',
    description: '45-minute grooming session',
    durationMinutes: 45,
    priceCents: 25000,
    currency: 'ZAR',
    attributes: { walkInsAllowed: false },
    isActive: true,
    createdAt: new Date('2026-12-28T03:00:00.000Z'),
    updatedAt: new Date('2026-12-28T03:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: CatalogItemsRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new CatalogItemsRepository(database);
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

  describe('listActiveByTenant', () => {
    it('filters by tenantId and isActive = true inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listActiveByTenant(tenantId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"is_active"');
      expect(query.params).toEqual([tenantId, true]);
    });
  });

  describe('listByTenant', () => {
    it('lists all tenant items ordered by name inside withTenant', async () => {
      const fake = createSelectTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByTenant(tenantId);

      expect(result).toEqual([row]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.orderBy).toHaveBeenCalledTimes(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewCatalogItemRow = {
      tenantId,
      kind: 'service',
      name: 'Haircut & Beard Trim',
      durationMinutes: 45,
      priceCents: 25000,
    };

    it('inserts inside withTenant and returns the created row', async () => {
      const fake = createInsertTx([row]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(row);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(catalogItems);
      expect(fake.values).toHaveBeenCalledWith(input);
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create catalog item row',
      );
    });
  });

  describe('update', () => {
    it('updates fields and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, priceCents: 28000 };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.update(tenantId, row.id, { priceCents: 28000 });

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          priceCents: 28000,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });

  describe('setActive', () => {
    it('toggles isActive and refreshes updatedAt inside withTenant', async () => {
      const updated = { ...row, isActive: false };
      const fake = createUpdateTx([updated]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.setActive(tenantId, row.id, false);

      expect(result).toEqual(updated);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.set).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: false,
          updatedAt: expect.any(Date),
        }),
      );
    });
  });
});
