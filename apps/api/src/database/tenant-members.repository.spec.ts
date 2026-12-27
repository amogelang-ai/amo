import { ConfigService } from '@nestjs/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env.schema';
import { DatabaseService } from './database.service';
import { tenantMembers, type NewTenantMemberRow, type TenantMemberRow } from './schema';
import { TenantMembersRepository } from './tenant-members.repository';

const pgDialect = new PgDialect();

function createSelectTx(rows: TenantMemberRow[]) {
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

function createInsertTx(rows: TenantMemberRow[]) {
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

describe('TenantMembersRepository', () => {
  const validConfig = new ConfigService<Env, true>({
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    REDIS_URL: 'redis://localhost:6379',
  });

  const tenantId = '11111111-2222-4333-8444-555555555555';
  const memberRow: TenantMemberRow = {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tenantId,
    email: 'lerato@studio.co.za',
    passwordHash: '$argon2id$hashed-value',
    fullName: 'Lerato Mokoena',
    role: 'owner',
    isActive: true,
    createdAt: new Date('2026-12-27T10:00:00.000Z'),
  };

  let database: DatabaseService;
  let repository: TenantMembersRepository;

  beforeEach(() => {
    database = new DatabaseService(validConfig);
    repository = new TenantMembersRepository(database);
  });

  afterEach(async () => {
    await database.onModuleDestroy();
  });

  describe('findById', () => {
    it('scopes the query with withTenant and filters by tenantId and id', async () => {
      const fake = createSelectTx([memberRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, memberRow.id);

      expect(result).toEqual(memberRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantMembers);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"id"');
      expect(query.params).toEqual([tenantId, memberRow.id]);
    });

    it('returns undefined when no member matches', async () => {
      const fake = createSelectTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findById(tenantId, memberRow.id);

      expect(result).toBeUndefined();
    });
  });

  describe('findByEmail', () => {
    it('trims and lowercases email before querying inside withTenant', async () => {
      const fake = createSelectTx([memberRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.findByEmail(tenantId, '  Lerato@Studio.CO.ZA  ');

      expect(result).toEqual(memberRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantMembers);
      expect(fake.limit).toHaveBeenCalledWith(1);

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.sql).toContain('"email"');
      expect(query.params).toEqual([tenantId, 'lerato@studio.co.za']);
    });
  });

  describe('listByTenant', () => {
    it('returns all member rows for the tenant inside withTenant', async () => {
      const fake = createSelectTx([memberRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.listByTenant(tenantId);

      expect(result).toEqual([memberRow]);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.from).toHaveBeenCalledWith(tenantMembers);
      expect(fake.limit).not.toHaveBeenCalled();

      const query = pgDialect.sqlToQuery(getRequiredCondition(fake.capturedConditions[0]));
      expect(query.sql).toContain('"tenant_id"');
      expect(query.params).toEqual([tenantId]);
    });
  });

  describe('create', () => {
    const input: NewTenantMemberRow = {
      tenantId,
      email: '  Lerato@Studio.CO.ZA  ',
      passwordHash: '$argon2id$hashed-value',
      fullName: 'Lerato Mokoena',
      role: 'owner',
    };

    it('normalizes email, inserts inside withTenant, and returns the created row', async () => {
      const fake = createInsertTx([memberRow]);
      const withTenantSpy = mockWithTenant(database, tenantId, fake.tx);

      const result = await repository.create(input);

      expect(result).toEqual(memberRow);
      expect(withTenantSpy).toHaveBeenCalledTimes(1);
      expect(fake.insert).toHaveBeenCalledWith(tenantMembers);
      expect(fake.values).toHaveBeenCalledWith({
        ...input,
        email: 'lerato@studio.co.za',
      });
      expect(fake.returning).toHaveBeenCalledTimes(1);
    });

    it('throws if insert returns no row', async () => {
      const fake = createInsertTx([]);
      mockWithTenant(database, tenantId, fake.tx);

      await expect(repository.create(input)).rejects.toThrow(
        'Failed to create tenant member row',
      );
    });
  });
});
